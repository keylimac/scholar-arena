using System.Globalization;
using System.Text.RegularExpressions;
using ScholarArena.Models;

namespace ScholarArena.Services;

/// <summary>
/// Reads the text of a course syllabus and pulls out the dated work: assignments, projects,
/// quizzes and exams. It also picks up the course code/name, instructor, term and (when the
/// syllabus states one) the class meeting time so the course can be created as a class.
///
/// How a line is read:
///   1. It must contain a date  ("Sep 15", "September 15, 2026", "9/15", "9/15/26", "2026-09-15").
///   2. It must contain a keyword that says what it is (homework, quiz, midterm, final, project…).
///      Lines with a date but no keyword (lectures, holidays, office hours…) are ignored.
///   3. The title is what's left once the date, "Week N", "due" and any "(15%)" weight are removed.
///
/// Dates without a year use the term in the header ("Fall 2026"): fall dates from January to May
/// belong to the next calendar year. With no term, the current year is used.
///
/// Parsing is pure (no database, no clock — "today" is passed in) so it can be unit tested.
/// Nothing is saved here; the API returns a preview first and only creates things once confirmed.
/// </summary>
public static class SyllabusParser
{
    public const int MaxChars = 200_000;
    public const int MaxItems = 120;

    public static SyllabusParseResult Parse(string? text, DateTime today)
    {
        var result = new SyllabusParseResult();
        if (string.IsNullOrWhiteSpace(text)) { result.Errors.Add("The file is empty."); return result; }
        if (text.Length > MaxChars) { result.Errors.Add($"The file is too large (limit {MaxChars / 1000} KB)."); return result; }
        if (text.Contains('\0')) { result.Errors.Add("The file doesn't look like text."); return result; }

        var lines = text.Replace("\r\n", "\n").Replace('\r', '\n').Split('\n')
            .Select(l => l.Replace("\t", "  ").Replace("|", "  ").Trim()).ToList();

        ReadHeader(lines, result);
        var resolve = YearResolver(result.Term, today);

        var seen = new HashSet<string>();
        for (int i = 0; i < lines.Count; i++)
        {
            var line = lines[i];
            if (line.Length < 4) continue;
            var date = FindDate(line, resolve);
            if (date is null) continue;
            var kind = KindOf(line);
            if (kind is null) { if (!IsSkippable(line)) result.IgnoredLines++; continue; }

            var item = BuildItem(line, i + 1, kind, date.Value.Date, date.Value.Match);
            item.Past = date.Value.Date.Date < today.Date;
            var key = item.Kind + "|" + item.Title.ToLowerInvariant() + "|" + item.Date;
            if (!seen.Add(key)) continue;
            result.Items.Add(item);
            if (result.Items.Count >= MaxItems) { result.Errors.Add($"Only the first {MaxItems} items were read."); break; }
        }
        result.Items = result.Items.OrderBy(x => x.Date, StringComparer.Ordinal).ThenBy(x => x.Line).ToList();
        if (result.Items.Count == 0)
            result.Errors.Add("No dated assignments or exams were found. A line needs a date (like \"Sep 15\") and a word like homework, quiz, exam or project.");
        return result;
    }

    // ─────────────────────────────── header (course, term, instructor, meeting) ───────────────────────────────

    private static readonly Regex CourseLine = new(
        @"^\s*(?:syllabus\s*[:\-–]?\s*)?([A-Za-z]{2,5}\s?-?\d{3,4}[A-Za-z]?(?:-\d{1,3})?)\s*(?:[:\-–|]\s*|\s+)?(.*)$",
        RegexOptions.Compiled | RegexOptions.IgnoreCase);
    private static readonly Regex TermRx = new(@"\b(Fall|Spring|Summer|Winter)\s+(20\d{2})\b", RegexOptions.Compiled | RegexOptions.IgnoreCase);

    private static void ReadHeader(List<string> lines, SyllabusParseResult r)
    {
        var head = lines.Where(l => l != "").Take(45).ToList();

        foreach (var l in head)
        {
            var t = TermRx.Match(l);
            if (t.Success) { r.Term = char.ToUpper(t.Groups[1].Value[0]) + t.Groups[1].Value[1..].ToLowerInvariant() + " " + t.Groups[2].Value; break; }
        }

        foreach (var l in head.Take(12))
        {
            var m = CourseLine.Match(l);
            if (!m.Success || (KindOf(l) is not null && FindDate(l, (mo, d, y) => DateTime.Today) is not null)) continue;
            r.Code = Regex.Replace(m.Groups[1].Value.Trim(), @"\s+", " ");
            var name = m.Groups[2].Value;
            name = TermRx.Replace(name, "");
            name = Regex.Replace(name, @"(?i)\bsyllabus\b", "");
            name = name.Trim(' ', '-', '–', ':', ',', '(', ')', '.');
            r.Name = name;
            break;
        }

        foreach (var l in head)
        {
            var m = Regex.Match(l, @"^(?i:instructor|professor|teacher|faculty|taught by)\s*[:\-]\s*(.+)$");
            if (!m.Success) continue;
            var v = Regex.Split(m.Groups[1].Value, @"\s{2,}|\s[–—]\s|\(|<|,\s*(?:Ph|M)\.?D")[0].Trim(' ', ',', ';');
            if (v != "") { r.Instructor = v; break; }
        }

        string location = "";
        foreach (var l in head)
        {
            var m = Regex.Match(l, @"^(?i:room|location|classroom|where)\s*[:\-]\s*(.+)$");
            if (m.Success) { location = m.Groups[1].Value.Trim(); break; }
        }

        List<string> days = new(); string start = "", end = "", after = "";
        foreach (var l in head)
        {
            if (ScheduleImporter.TryParseMeeting(l, out days, out start, out end, out _, out after)) break;
            days = new();
        }
        if (location == "" && after != "")
        {
            var cleaned = Regex.Replace(after.Trim(), @"^(?i:in|at|,|-|–)\s*", "").Trim();
            location = Regex.Split(cleaned, @"\s{2,}|;")[0].Trim(' ', ',', '.', '-');
            if (Regex.IsMatch(location, @"(?i)^(dr|prof)\b")) location = "";
        }

        if (r.Code != "" || r.Name != "")
        {
            r.ClassRow = new ScheduleRow
            {
                Code = r.Code, Name = r.Name != "" ? r.Name : r.Code, Instructor = r.Instructor,
                Location = location, Days = days, Start = start == "" ? null : start, End = end == "" ? null : end,
            };
        }
    }

    // ─────────────────────────────── dates ───────────────────────────────

    private static readonly Regex MonthDate = new(
        @"\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:,?\s*(20\d{2}))?",
        RegexOptions.Compiled | RegexOptions.IgnoreCase);
    private static readonly Regex NumDate = new(@"(?<![\d/.])(\d{1,2})/(\d{1,2})(?:/(\d{2,4}))?(?![\d/])", RegexOptions.Compiled);
    private static readonly Regex IsoDate = new(@"\b(20\d{2})-(\d{1,2})-(\d{1,2})\b", RegexOptions.Compiled);
    private static readonly string[] MonthKeys = { "jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec" };

    public delegate DateTime YearResolve(int month, int day, int? explicitYear);

    private static YearResolve YearResolver(string? term, DateTime today)
    {
        var m = term is null ? null : TermRx.Match(term);
        if (m is { Success: true })
        {
            var season = m.Groups[1].Value.ToLowerInvariant();
            int year = int.Parse(m.Groups[2].Value, CultureInfo.InvariantCulture);
            return (mo, d, y) =>
            {
                int yr = y ?? (season == "fall" && mo <= 5 ? year + 1 : season == "winter" && mo <= 4 ? year + 1 : year);
                return SafeDate(yr, mo, d);
            };
        }
        return (mo, d, y) =>
        {
            var dt = SafeDate(y ?? today.Year, mo, d);
            // A date without a year that already passed long ago is most likely next year's.
            if (y is null && dt != DateTime.MinValue && dt < today.Date.AddDays(-120)) dt = SafeDate(today.Year + 1, mo, d);
            return dt;
        };
    }

    private static DateTime SafeDate(int y, int m, int d)
    {
        try { return new DateTime(y, m, d); } catch (ArgumentOutOfRangeException) { return DateTime.MinValue; }
    }

    private static (DateTime Date, Match Match)? FindDate(string line, YearResolve resolve)
    {
        (DateTime, Match)? best = null; int bestIdx = int.MaxValue;
        void Consider(Match m, int mo, int d, int? y)
        {
            if (!m.Success || m.Index >= bestIdx) return;
            var dt = resolve(mo, d, y);
            if (dt == DateTime.MinValue) return;
            best = (dt, m); bestIdx = m.Index;
        }

        var iso = IsoDate.Match(line);
        if (iso.Success) Consider(iso, int.Parse(iso.Groups[2].Value), int.Parse(iso.Groups[3].Value), int.Parse(iso.Groups[1].Value));

        var md = MonthDate.Match(line);
        if (md.Success)
        {
            int mo = Array.IndexOf(MonthKeys, md.Groups[1].Value[..3].ToLowerInvariant()) + 1;
            Consider(md, mo, int.Parse(md.Groups[2].Value), md.Groups[3].Success ? int.Parse(md.Groups[3].Value) : null);
        }

        var nd = NumDate.Match(line);
        if (nd.Success && int.Parse(nd.Groups[1].Value) is >= 1 and <= 12)
        {
            int? y = null;
            if (nd.Groups[3].Success) { y = int.Parse(nd.Groups[3].Value); if (y < 100) y += 2000; }
            Consider(nd, int.Parse(nd.Groups[1].Value), int.Parse(nd.Groups[2].Value), y);
        }
        return best;
    }

    // ─────────────────────────────── classifying a line ───────────────────────────────

    private static readonly Regex SkipRx = new(
        @"\b(no class|holiday|break|recess|office hours|withdraw|drop (?:deadline|date)|add/drop|last day to|registration|thanksgiving|reading day|review session|study session|class cancel|university closed|no deliverables?)\b",
        RegexOptions.Compiled | RegexOptions.IgnoreCase);
    private static readonly Regex ProjectRx = new(@"\b(project|paper|essay|presentation|portfolio|report|case study|capstone|proposal|demo|document|memo|submission|milestone|prototype|checkpoint|write-?up|slides)\b", RegexOptions.Compiled | RegexOptions.IgnoreCase);
    private static readonly Regex ExamRx = new(@"\b(exam|midterm|final|test)\b", RegexOptions.Compiled | RegexOptions.IgnoreCase);
    private static readonly Regex QuizRx = new(@"\bquiz(?:zes)?\b", RegexOptions.Compiled | RegexOptions.IgnoreCase);
    private static readonly Regex WorkRx = new(
        @"\b(homework|hw|assignment|problem set|pset|lab|worksheet|reading response|discussion|journal|reflection|exercise|sprint|deliverable)\b|\b(?:hw|lab|pa|p)\s?\d+\b",
        RegexOptions.Compiled | RegexOptions.IgnoreCase);

    private static bool IsSkippable(string line) => SkipRx.IsMatch(line);

    private static string? KindOf(string line)
    {
        if (SkipRx.IsMatch(line)) return null;
        if (ProjectRx.IsMatch(line)) return "project";
        if (ExamRx.IsMatch(line)) return "exam";
        if (QuizRx.IsMatch(line)) return "quiz";
        if (WorkRx.IsMatch(line)) return "assignment";
        return null;
    }

    // A syllabus table row arrives as cells separated by two or more spaces, e.g.
    //   "7   Midterm review   Midterm exam"  (week, topic, assessment).
    // Keep only the cells that name the graded work, so week numbers and lecture topics
    // don't end up in the title. Repeated cells collapse into one.
    private static string PickCells(string rest)
    {
        var cells = Regex.Split(rest.Trim(), @"\s{2,}").Select(c => c.Trim(' ', ',', ';', '-', '–')).Where(c => c != "").ToList();
        if (cells.Count <= 1) return rest;
        var keep = cells.Where(c => KindOf("1/1 " + c) is not null).ToList();
        if (keep.Count == 0) return rest;
        var picked = new List<string>();
        foreach (var c in keep)
        {
            var norm = Regex.Replace(c.ToLowerInvariant(), @"\W+", " ").Trim();
            if (picked.Any(p => Regex.Replace(p.ToLowerInvariant(), @"\W+", " ").Trim().Contains(norm))) continue;
            picked.RemoveAll(p => norm.Contains(Regex.Replace(p.ToLowerInvariant(), @"\W+", " ").Trim()));
            picked.Add(c);
        }
        return string.Join(" - ", picked);
    }

    private static SyllabusItem BuildItem(string line, int lineNo, string kind, DateTime date, Match dateMatch)
    {
        var rest = line.Remove(dateMatch.Index, dateMatch.Length);

        string? time = null;
        var tm = Regex.Match(rest, @"(?<![\d:/])(\d{1,2}(?::\d{2})?\s*[ap]\.?m\.?)(?![\w])", RegexOptions.IgnoreCase);
        if (tm.Success && ScheduleImporter.TryParseTime(Regex.Replace(tm.Groups[1].Value, @"[\s.]", ""), out var hhmm))
        {
            time = hhmm; rest = rest.Remove(tm.Index, tm.Length);
        }

        int weight = 0;
        var wm = Regex.Match(rest, @"\(?\b(\d{1,3})\s*%\)?");
        if (wm.Success) { weight = Math.Min(100, int.Parse(wm.Groups[1].Value, CultureInfo.InvariantCulture)); rest = rest.Remove(wm.Index, wm.Length); }

        rest = PickCells(rest);
        rest = Regex.Replace(rest, @"(?i)\bweeks?\s*\d+\b", " ");
        rest = Regex.Replace(rest, @"(?i)\b(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b[.,]?", " ");
        rest = Regex.Replace(rest, @"(?i)\b(due|by|before|on|at)\b[:]?", " ");
        rest = Regex.Replace(rest, @"\(\s*\)", " ");
        rest = Regex.Replace(rest, @"\s+", " ").Trim(' ', '-', '–', '—', ':', ',', ';', '•', '*', '·', '.', '(', ')', '\t');
        if (rest.Length > 120) rest = rest[..120].TrimEnd();
        if (rest == "") rest = kind switch { "exam" => "Exam", "quiz" => "Quiz", "project" => "Project", _ => "Assignment" };

        int importance = kind switch { "exam" or "project" => 3, "quiz" => 2, _ => 2 };
        if (weight >= 15) importance = 3; else if (weight > 0 && weight < 7 && kind is "assignment") importance = 1;
        else if (weight >= 7) importance = Math.Max(importance, 2);
        if (Regex.IsMatch(line, @"(?i)\b(final|midterm)\b")) importance = 3;

        int minutes = kind switch { "project" => 240, "assignment" => 90, _ => 60 };
        return new SyllabusItem
        {
            Line = lineNo, Title = rest, Kind = kind, Date = date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            Time = time, Weight = weight, Importance = importance, EstimatedMinutes = minutes,
        };
    }

    // ─────────────────────────────── duplicates + confirm ───────────────────────────────

    public static readonly string[] Kinds = { "assignment", "project", "quiz", "exam" };

    private static bool Same(string? a, string? b) => string.Equals((a ?? "").Trim(), (b ?? "").Trim(), StringComparison.OrdinalIgnoreCase);

    /// <summary>Flags items that already exist (same title and date) as an assignment or calendar event.</summary>
    public static void MarkDuplicates(List<SyllabusItem> items, IEnumerable<Assignment> assignments, IEnumerable<CalEvent> events)
    {
        var a = assignments.ToList(); var e = events.ToList();
        foreach (var it in items)
            it.Duplicate = a.Any(x => Same(x.Title, it.Title) && Same(x.Due, it.Date)) ||
                           e.Any(x => Same(x.Title, it.Title) && Same(x.Date, it.Date));
    }

    /// <summary>
    /// Re-validates items sent back from the (possibly edited) preview and returns what to create:
    /// assignments / projects become assignments (and show on the calendar on their due date);
    /// quizzes and exams become "exam" calendar events. Never trusts the client's own flags.
    /// </summary>
    public static (List<AssignmentDto> Assignments, List<EventDto> Events, List<SyllabusSkip> Skipped) PlanImport(
        IEnumerable<SyllabusItem>? items, string? className, IEnumerable<Assignment> existingAssignments, IEnumerable<CalEvent> existingEvents)
    {
        var assignments = new List<AssignmentDto>(); var events = new List<EventDto>(); var skipped = new List<SyllabusSkip>();
        var ea = existingAssignments.ToList(); var ee = existingEvents.ToList();
        className = (className ?? "").Trim();
        if (className.Length > 120) className = className[..120];

        foreach (var input in (items ?? Enumerable.Empty<SyllabusItem>()).Take(MaxItems))
        {
            if (input is null) continue;
            var title = (input.Title ?? "").Trim(); if (title.Length > 120) title = title[..120];
            var label = title != "" ? title : "(untitled)";
            var kind = (input.Kind ?? "").Trim().ToLowerInvariant();
            if (title == "") { skipped.Add(new SyllabusSkip(label, "A title is required.")); continue; }
            if (!Kinds.Contains(kind)) { skipped.Add(new SyllabusSkip(label, "Unknown type.")); continue; }
            if (!DateTime.TryParseExact(input.Date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _))
            { skipped.Add(new SyllabusSkip(label, "Date must be yyyy-MM-dd.")); continue; }
            string? time = string.IsNullOrWhiteSpace(input.Time) ? null : input.Time.Trim();
            if (time != null && !StudyPlanner.Time(time, out _)) { skipped.Add(new SyllabusSkip(label, "Time must be HH:mm.")); continue; }

            bool dup = ea.Any(x => Same(x.Title, title) && Same(x.Due, input.Date)) ||
                       ee.Any(x => Same(x.Title, title) && Same(x.Date, input.Date));
            if (dup) { skipped.Add(new SyllabusSkip(label, "Already on your calendar.")); continue; }

            int importance = Math.Clamp(input.Importance, 1, 3);
            if (kind is "assignment" or "project")
            {
                assignments.Add(new AssignmentDto(title, className, input.Date, time, "From syllabus", null, "none",
                    Math.Clamp(input.EstimatedMinutes <= 0 ? 60 : input.EstimatedMinutes, 5, 1440), importance));
                ea.Add(new Assignment { Title = title, Due = input.Date });
            }
            else
            {
                string? end = null;
                if (time != null && StudyPlanner.Time(time, out var mins)) end = StudyPlanner.Clock(Math.Min(mins + 60, 23 * 60 + 59));
                events.Add(new EventDto(title,
                    "exam", className, input.Date, time, end, "none", "none", "From syllabus"));
                ee.Add(new CalEvent { Title = title, Date = input.Date });
            }
        }
        return (assignments, events, skipped);
    }
}

public sealed class SyllabusItem
{
    public int Line { get; set; }
    public string Title { get; set; } = "";
    /// <summary>assignment | project | quiz | exam</summary>
    public string Kind { get; set; } = "assignment";
    public string Date { get; set; } = "";
    public string? Time { get; set; }
    public int Weight { get; set; }
    public int Importance { get; set; } = 2;
    public int EstimatedMinutes { get; set; } = 60;
    /// <summary>Preview only: this item is already on the student's calendar.</summary>
    public bool Duplicate { get; set; }
    /// <summary>Preview only: the date is before today (the preview leaves these unticked).</summary>
    public bool Past { get; set; }
}

public sealed class SyllabusParseResult
{
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public string Term { get; set; } = "";
    public string Instructor { get; set; } = "";
    /// <summary>The course as a class row (so the syllabus can also create the class). Null if no course was found.</summary>
    public ScheduleRow? ClassRow { get; set; }
    public List<SyllabusItem> Items { get; set; } = new();
    public List<string> Errors { get; set; } = new();
    public int IgnoredLines { get; set; }
}

public sealed record SyllabusSkip(string Title, string Reason);
public sealed record SyllabusPreviewRequest(string? FileName, string? Content, string? Base64, string? LocalNow);
public sealed record SyllabusImportRequest(string? ClassName, List<SyllabusItem>? Items, ScheduleRow? NewClass);
