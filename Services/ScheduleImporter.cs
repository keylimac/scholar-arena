using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using ScholarArena.Models;

namespace ScholarArena.Services;

/// <summary>
/// Turns an uploaded class-schedule file into class rows the student can review,
/// then into <see cref="ClassDto"/>s for <see cref="ClassStore.CreateAsync"/>.
///
/// Supported formats (decided by file extension):
///   • .csv  — header row required. Recognised columns (case-insensitive, aliases allowed):
///             name/course/title, code/course code, days/meeting days, start/start time,
///             end/end time, time/times (a range such as "9:00-10:15 AM"),
///             instructor/professor, location/room, workload.
///   • .ics  — calendar export. Each VEVENT becomes a class; weekly RRULE BYDAY gives the
///             meeting days, DTSTART/DTEND give the times, SUMMARY/LOCATION/DESCRIPTION
///             the name, room and instructor ("Instructor: ..." line).
///
/// Parsing is pure (no database, no clock) so it can be unit tested. Nothing is saved
/// here; the API returns a preview first and only creates classes once confirmed.
/// </summary>
public static class ScheduleImporter
{
    public const int MaxFileChars = 200_000;   // ~200 KB of text is far more than any schedule
    public const int MaxRows = 50;

    private static readonly string[] DayLabels = { "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun" };

    // ─────────────────────────────── entry point ───────────────────────────────

    public static ScheduleParseResult Parse(string? fileName, string? content)
    {
        var result = new ScheduleParseResult();
        var ext = Path.GetExtension(fileName ?? "").ToLowerInvariant();
        if (ext is not (".csv" or ".ics" or ".txt" or ".text" or ".md"))
        {
            result.Errors.Add("Unsupported file type. Upload a .csv, .ics, .docx or .txt schedule.");
            return result;
        }
        if (string.IsNullOrWhiteSpace(content))
        {
            result.Errors.Add("The file is empty.");
            return result;
        }
        if (content.Length > MaxFileChars)
        {
            result.Errors.Add($"The file is too large (limit {MaxFileChars / 1000} KB).");
            return result;
        }
        if (content.Contains('\0'))
        {
            result.Errors.Add("The file doesn't look like text. Upload a .csv or .ics schedule.");
            return result;
        }

        if (ext == ".csv") ParseCsv(content, result);
        else if (ext == ".ics") ParseIcs(content, result);
        else ParseText(content, result);

        result.Rows = MergeSameCourse(result.Rows);
        if (result.Rows.Count > MaxRows)
        {
            result.Errors.Add($"Only the first {MaxRows} classes were read.");
            result.Rows = result.Rows.Take(MaxRows).ToList();
        }
        if (result.Rows.Count == 0 && result.Errors.Count == 0)
            result.Errors.Add("No classes were found in the file.");
        return result;
    }

    // ─────────────────────────────── CSV ───────────────────────────────

    private static readonly Dictionary<string, string> CsvAliases = new(StringComparer.OrdinalIgnoreCase)
    {
        ["name"] = "name", ["course"] = "name", ["course name"] = "name", ["class"] = "name", ["class name"] = "name", ["title"] = "name",
        ["code"] = "code", ["course code"] = "code", ["course id"] = "code", ["course number"] = "code", ["section"] = "code",
        ["days"] = "days", ["day"] = "days", ["meeting days"] = "days", ["meets"] = "days",
        ["start"] = "start", ["start time"] = "start", ["begin"] = "start", ["from"] = "start",
        ["end"] = "end", ["end time"] = "end", ["finish"] = "end", ["to"] = "end",
        ["time"] = "time", ["times"] = "time", ["meeting time"] = "time", ["meeting times"] = "time",
        ["instructor"] = "instructor", ["professor"] = "instructor", ["teacher"] = "instructor", ["faculty"] = "instructor",
        ["location"] = "location", ["room"] = "location", ["building"] = "location", ["where"] = "location",
        ["workload"] = "workload",
    };

    private static void ParseCsv(string content, ScheduleParseResult result)
    {
        var lines = ReadCsv(content);
        if (lines.Count == 0) { result.Errors.Add("No classes were found in the file."); return; }

        var header = lines[0].Fields.Select(h => CsvAliases.TryGetValue(h.Trim().Trim('﻿'), out var k) ? k : "").ToList();
        if (!header.Contains("name") && !header.Contains("code"))
        {
            result.Errors.Add("The first row must be a header with at least a Name or Code column.");
            return;
        }

        foreach (var line in lines.Skip(1))
        {
            if (line.Fields.All(string.IsNullOrWhiteSpace)) continue;
            string Get(string key)
            {
                var i = header.IndexOf(key);
                return i >= 0 && i < line.Fields.Count ? line.Fields[i].Trim() : "";
            }

            var row = new ScheduleRow
            {
                Line = line.Number,
                Name = Get("name"), Code = Get("code"),
                Instructor = Get("instructor"), Location = Get("location"),
            };
            if (row.Name == "") row.Name = row.Code;

            var problems = new List<string>();
            var daysText = Get("days");
            if (daysText != "")
            {
                if (TryParseDays(daysText, out var days)) row.Days = days;
                else problems.Add($"couldn't read days \"{daysText}\"");
            }

            string startText = Get("start"), endText = Get("end"), timeText = Get("time");
            if (timeText != "" && startText == "" && endText == "")
            {
                if (TrySplitRange(timeText, out var s, out var e)) { startText = s; endText = e; }
                else problems.Add($"couldn't read time \"{timeText}\"");
            }
            ApplyTimes(row, startText, endText, problems);

            var wl = Get("workload");
            if (wl != "")
            {
                if (int.TryParse(wl, out var w) && w is >= 1 and <= 5) row.Workload = w;
                else problems.Add("workload must be 1–5");
            }

            Finish(row, problems, result);
        }
    }

    private sealed record CsvLine(int Number, List<string> Fields);

    // Small RFC-4180 reader: quoted fields, "" escapes, commas/newlines inside quotes.
    private static List<CsvLine> ReadCsv(string text)
    {
        var lines = new List<CsvLine>();
        var fields = new List<string>();
        var cur = new StringBuilder();
        bool quoted = false;
        int lineNo = 1, startLine = 1;
        for (int i = 0; i < text.Length; i++)
        {
            char ch = text[i];
            if (quoted)
            {
                if (ch == '"' && i + 1 < text.Length && text[i + 1] == '"') { cur.Append('"'); i++; }
                else if (ch == '"') quoted = false;
                else { if (ch == '\n') lineNo++; cur.Append(ch); }
                continue;
            }
            switch (ch)
            {
                case '"': quoted = true; break;
                case ',': fields.Add(cur.ToString()); cur.Clear(); break;
                case '\r': break;
                case '\n':
                    fields.Add(cur.ToString()); cur.Clear();
                    lines.Add(new CsvLine(startLine, fields));
                    fields = new List<string>();
                    lineNo++; startLine = lineNo;
                    break;
                default: cur.Append(ch); break;
            }
        }
        if (cur.Length > 0 || fields.Count > 0) { fields.Add(cur.ToString()); lines.Add(new CsvLine(startLine, fields)); }
        return lines;
    }

    // ─────────────────────────────── plain text (.txt / text from .docx) ───────────────────────────────
    //
    // Registrar-style schedules, one class per line (columns separated by spaces, tabs or "|"):
    //   CSCI 4250-001  Software Engineering I   TR 9:30 AM - 10:45 AM   Gilbert 109   Dr. Example
    // A line needs a days + time range to count as a class; headings and other lines are ignored.

    private static readonly Regex CodePrefix = new(
        @"^\s*([A-Za-z]{2,5}\s?-?\d{3,4}[A-Za-z]?(?:-\d{1,3})?)\b[\s:.\-–|]*", RegexOptions.Compiled);

    private static readonly Regex TimeRange = new(
        @"(?<![\d:])(\d{1,2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?)\s*(?:-|–|—|\bto\b)\s*(\d{1,2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?)(?![\d])",
        RegexOptions.Compiled | RegexOptions.IgnoreCase);

    private static void ParseText(string content, ScheduleParseResult result)
    {
        int lineNo = 0;
        foreach (var raw in content.Replace("\r\n", "\n").Replace('\r', '\n').Split('\n'))
        {
            lineNo++;
            var line = raw.Replace("\t", "  ").Replace("|", "  ").Trim();
            if (line.Length < 8) continue;
            if (!TryParseMeeting(line, out var days, out var start, out var end, out var before, out var after)) continue;

            var row = new ScheduleRow { Line = lineNo, Days = days, Start = start, End = end };
            var m = CodePrefix.Match(before);
            if (m.Success) { row.Code = m.Groups[1].Value.Trim(); before = before[m.Length..]; }
            row.Name = before.Trim(' ', '-', '–', ':', ',', '.');
            if (row.Name == "") row.Name = row.Code;

            // Whatever follows the time is a room and/or an instructor.
            foreach (var chunk in Regex.Split(after.Trim(), @"\s{2,}|\s[-–]\s|;").Select(c => c.Trim(' ', ',', '-', '–')).Where(c => c != ""))
            {
                if (Regex.IsMatch(chunk, @"^(?i:dr|prof|professor|mr|mrs|ms|instructor)\b\.?")) { if (row.Instructor == "") row.Instructor = Regex.Replace(chunk, @"(?i)^instructor:?\s*", ""); }
                else if (row.Location == "") row.Location = chunk;
            }
            Finish(row, new List<string>(), result);
        }
    }

    /// <summary>
    /// Finds a "days + time range" meeting in a line of text, e.g. "TR 9:30 AM - 10:45 AM" or
    /// "MWF 1:00-1:50 PM". <paramref name="before"/> / <paramref name="after"/> are the text on
    /// either side of the meeting (before excludes the day letters). Shared with the syllabus parser.
    /// </summary>
    public static bool TryParseMeeting(string line, out List<string> days, out string start, out string end,
        out string before, out string after)
    {
        days = new(); start = end = before = after = "";
        foreach (Match m in TimeRange.Matches(line))
        {
            var s = m.Groups[1].Value.Trim(); var e = m.Groups[2].Value.Trim();
            // Avoid matching things like "4250-001": the end must have minutes or am/pm.
            if (!Regex.IsMatch(e, @"[:ap]", RegexOptions.IgnoreCase)) continue;

            // Walk backwards over the words just before the time and keep the ones that are day names.
            var head = line[..m.Index].TrimEnd();
            var dayWords = new List<string>();
            int cut = head.Length;
            var tokens = Regex.Matches(head, @"\S+").Cast<Match>().ToList();
            for (int i = tokens.Count - 1; i >= 0; i--)
            {
                var t = tokens[i].Value.Trim(',', '.', ';', '(', ')', ':');
                if (t.Length > 0 && t.Length <= 20 && TryParseDays(t, out var d) && d.Count > 0 &&
                    !t.Equals("online", StringComparison.OrdinalIgnoreCase)) { dayWords.Insert(0, t); cut = tokens[i].Index; }
                else break;
            }
            if (dayWords.Count == 0) continue;
            if (!TryParseDays(string.Join(" ", dayWords), out days) || days.Count == 0) continue;

            var probs = new List<string>();
            var row = new ScheduleRow();
            ApplyTimes(row, s, e, probs);
            if (probs.Count > 0 || row.Start == null || row.End == null) { days = new(); continue; }
            start = row.Start; end = row.End;
            before = head[..cut].TrimEnd();
            after = line[(m.Index + m.Length)..];
            return true;
        }
        days = new();
        return false;
    }

    // ─────────────────────────────── ICS ───────────────────────────────

    private static void ParseIcs(string content, ScheduleParseResult result)
    {
        // Unfold continuation lines (RFC 5545 §3.1): a line starting with space/tab continues the previous one.
        var raw = content.Replace("\r\n", "\n").Replace('\r', '\n').Split('\n');
        var lines = new List<(int No, string Text)>();
        for (int i = 0; i < raw.Length; i++)
        {
            if (raw[i].Length > 0 && (raw[i][0] == ' ' || raw[i][0] == '\t') && lines.Count > 0)
                lines[^1] = (lines[^1].No, lines[^1].Text + raw[i][1..]);
            else lines.Add((i + 1, raw[i]));
        }
        if (!lines.Any(l => l.Text.Trim().Equals("BEGIN:VCALENDAR", StringComparison.OrdinalIgnoreCase)))
        {
            result.Errors.Add("This .ics file has no BEGIN:VCALENDAR section.");
            return;
        }

        Dictionary<string, string>? ev = null;
        int evLine = 0;
        foreach (var (no, text) in lines)
        {
            var t = text.Trim();
            if (t.Equals("BEGIN:VEVENT", StringComparison.OrdinalIgnoreCase)) { ev = new(StringComparer.OrdinalIgnoreCase); evLine = no; continue; }
            if (t.Equals("END:VEVENT", StringComparison.OrdinalIgnoreCase))
            {
                if (ev != null) IcsEventToRow(ev, evLine, result); // adds the row (or an error) to result
                ev = null; continue;
            }
            if (ev == null) continue;
            var colon = t.IndexOf(':');
            if (colon <= 0) continue;
            var key = t[..colon].Split(';')[0].ToUpperInvariant();
            if (!ev.ContainsKey(key)) ev[key] = t[(colon + 1)..];
        }
    }

    private static void IcsEventToRow(Dictionary<string, string> ev, int line, ScheduleParseResult result)
    {
        var summary = IcsText(ev.GetValueOrDefault("SUMMARY") ?? "");
        var row = new ScheduleRow { Line = line, Location = IcsText(ev.GetValueOrDefault("LOCATION") ?? "") };

        // "CSCI 4250 - Software Engineering" / "CSCI 4250: Software Engineering" → code + name.
        var m = Regex.Match(summary, @"^\s*([A-Za-z]{2,5}\s?-?\d{3,4}[A-Za-z]?(?:-\d{1,3})?)\s*[-:–|]\s*(.+)$");
        if (m.Success) { row.Code = m.Groups[1].Value.Trim(); row.Name = m.Groups[2].Value.Trim(); }
        else row.Name = summary.Trim();

        var desc = IcsText(ev.GetValueOrDefault("DESCRIPTION") ?? "");
        var inst = Regex.Match(desc, @"(?im)^\s*(?:instructor|professor|teacher)\s*:\s*(.+)$");
        if (inst.Success) row.Instructor = inst.Groups[1].Value.Trim();

        var problems = new List<string>();
        var start = IcsDateTime(ev.GetValueOrDefault("DTSTART"));
        var end = IcsDateTime(ev.GetValueOrDefault("DTEND"));
        if (start is null) problems.Add("missing or unreadable DTSTART");
        else
        {
            row.Start = start.Value.ToString("HH:mm", CultureInfo.InvariantCulture);
            if (end is not null) row.End = end.Value.ToString("HH:mm", CultureInfo.InvariantCulture);
        }

        var rrule = ev.GetValueOrDefault("RRULE") ?? "";
        var byDay = Regex.Match(rrule, @"(?i)BYDAY=([A-Z0-9,+-]+)");
        if (byDay.Success)
        {
            var codes = new[] { "MO", "TU", "WE", "TH", "FR", "SA", "SU" };
            foreach (var part in byDay.Groups[1].Value.Split(','))
            {
                var code = Regex.Replace(part, "[^A-Za-z]", "").ToUpperInvariant();
                var i = Array.IndexOf(codes, code);
                if (i >= 0 && !row.Days.Contains(DayLabels[i])) row.Days.Add(DayLabels[i]);
            }
        }
        else if (start is not null)
        {
            // A single event (or FREQ=WEEKLY without BYDAY) meets on DTSTART's weekday.
            row.Days.Add(DayLabels[((int)start.Value.DayOfWeek + 6) % 7]);
        }
        row.Days = SortDays(row.Days);

        if (start is not null && end is not null && TimeToMinutes(row.End) <= TimeToMinutes(row.Start))
            problems.Add("end time is not after start time");

        Finish(row, problems, result);
    }

    private static DateTime? IcsDateTime(string? v)
    {
        if (string.IsNullOrWhiteSpace(v)) return null;
        v = v.Trim().TrimEnd('Z', 'z');
        string[] formats = { "yyyyMMdd'T'HHmmss", "yyyyMMdd'T'HHmm" };
        return DateTime.TryParseExact(v, formats, CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d : null;
    }

    private static string IcsText(string s) =>
        s.Replace("\\n", "\n").Replace("\\N", "\n").Replace("\\,", ",").Replace("\\;", ";").Replace("\\\\", "\\");

    // ─────────────────────────────── shared helpers ───────────────────────────────

    private static void ApplyTimes(ScheduleRow row, string startText, string endText, List<string> problems)
    {
        // "9:00" + "10:15 AM" → borrow the meridiem from the end time.
        var endMer = Regex.Match(endText, @"(?i)\b([ap])\.?m?\.?\s*$");
        if (startText != "" && !Regex.IsMatch(startText, @"(?i)[ap]\.?m?\.?\s*$") && endMer.Success &&
            TryParseTime(startText + " " + endMer.Groups[1].Value + "m", out var guess) &&
            TryParseTime(endText, out var endT) &&
            // Keep "11:00 - 12:15 PM" as 11:00 AM rather than 11:00 PM.
            TimeToMinutes(guess) < TimeToMinutes(endT))
        {
            startText = guess;
        }

        if (startText != "")
        {
            if (TryParseTime(startText, out var s)) row.Start = s; else problems.Add($"couldn't read start time \"{startText}\"");
        }
        if (endText != "")
        {
            if (TryParseTime(endText, out var e)) row.End = e; else problems.Add($"couldn't read end time \"{endText}\"");
        }
        if (row.Start != null && row.End != null && TimeToMinutes(row.End) <= TimeToMinutes(row.Start))
            problems.Add("end time is not after start time");
        if ((row.Start == null) != (row.End == null) && problems.Count == 0)
            problems.Add("needs both a start and an end time");
    }

    private static void Finish(ScheduleRow row, List<string> problems, ScheduleParseResult result)
    {
        row.Name = Clip(row.Name, 120); row.Code = Clip(row.Code, 40);
        row.Instructor = Clip(row.Instructor, 120); row.Location = Clip(row.Location, 120);
        if (row.Name == "") problems.Insert(0, "missing class name");
        if (problems.Count > 0)
        {
            row.Invalid = true;
            result.Errors.Add($"Line {row.Line}: " + string.Join("; ", problems) + ".");
            return;
        }
        result.Rows.Add(row);
    }

    // Course files often list each meeting separately (e.g. one ICS event per weekday).
    // Same name+code+time+location → one class meeting on the union of the days.
    private static List<ScheduleRow> MergeSameCourse(List<ScheduleRow> rows)
    {
        var merged = new List<ScheduleRow>();
        foreach (var r in rows.Where(r => !r.Invalid))
        {
            var same = merged.FirstOrDefault(m =>
                Eq(m.Name, r.Name) && Eq(m.Code, r.Code) && m.Start == r.Start && m.End == r.End && Eq(m.Location, r.Location));
            if (same == null) { merged.Add(r); continue; }
            same.Days = SortDays(same.Days.Union(r.Days).ToList());
            if (same.Instructor == "") same.Instructor = r.Instructor;
        }
        return merged;
    }

    /// <summary>
    /// Parses day text such as "MWF", "TTh", "TR", "Tu/Th", "Mon, Wed", "Monday Wednesday", "M W F".
    /// Returns days in Mon..Sun order using the same labels the class form uses.
    /// </summary>
    public static bool TryParseDays(string? text, out List<string> days)
    {
        days = new List<string>();
        if (string.IsNullOrWhiteSpace(text)) return false;
        var s = text.Trim().ToLowerInvariant();
        if (s is "tba" or "tbd" or "online" or "async" or "asynchronous" or "arranged") return true; // no fixed meetings

        var tokens = Regex.Split(s, @"[\s,/;&+\-|]+").Where(t => t != "").ToList();
        var found = new HashSet<int>();
        foreach (var token in tokens)
        {
            var full = FullDay(token);
            if (full >= 0) { found.Add(full); continue; }
            // Compact letters: M T W R F S U, with Th/Tu/Sa/Su two-letter forms.
            int i = 0;
            while (i < token.Length)
            {
                string two = i + 1 < token.Length ? token.Substring(i, 2) : "";
                if (two == "th") { found.Add(3); i += 2; continue; }
                if (two == "tu") { found.Add(1); i += 2; continue; }
                if (two == "sa") { found.Add(5); i += 2; continue; }
                if (two == "su") { found.Add(6); i += 2; continue; }
                if (two == "mo") { found.Add(0); i += 2; continue; }
                if (two == "we") { found.Add(2); i += 2; continue; }
                if (two == "fr") { found.Add(4); i += 2; continue; }
                switch (token[i])
                {
                    case 'm': found.Add(0); break;
                    case 't': found.Add(1); break;
                    case 'w': found.Add(2); break;
                    case 'r': found.Add(3); break;
                    case 'f': found.Add(4); break;
                    case 's': found.Add(5); break;
                    case 'u': found.Add(6); break;
                    default: days = new List<string>(); return false;
                }
                i++;
            }
        }
        days = found.OrderBy(d => d).Select(d => DayLabels[d]).ToList();
        return days.Count > 0;
    }

    private static int FullDay(string t)
    {
        string[][] names =
        {
            new[] { "mon", "monday" }, new[] { "tue", "tues", "tuesday" }, new[] { "wed", "weds", "wednesday" },
            new[] { "thu", "thur", "thurs", "thursday" }, new[] { "fri", "friday" }, new[] { "sat", "saturday" }, new[] { "sun", "sunday" },
        };
        for (int i = 0; i < names.Length; i++) if (names[i].Contains(t)) return i;
        return -1;
    }

    /// <summary>Accepts "9:00", "09:00", "9am", "9:30 PM", "1330", "13:30" → "HH:mm".</summary>
    public static bool TryParseTime(string? text, out string hhmm)
    {
        hhmm = "";
        if (string.IsNullOrWhiteSpace(text)) return false;
        var m = Regex.Match(text.Trim(), @"(?i)^(\d{1,2})(?::?(\d{2}))?\s*([ap])?\.?\s*(?:m\.?)?$");
        if (!m.Success) return false;
        int h = int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture);
        int min = m.Groups[2].Success ? int.Parse(m.Groups[2].Value, CultureInfo.InvariantCulture) : 0;
        if (min > 59) return false;
        if (m.Groups[3].Success)
        {
            if (h < 1 || h > 12) return false;
            var pm = m.Groups[3].Value.Equals("p", StringComparison.OrdinalIgnoreCase);
            h = h % 12 + (pm ? 12 : 0);
        }
        else if (h > 23) return false;
        hhmm = $"{h:00}:{min:00}";
        return true;
    }

    private static bool TrySplitRange(string text, out string start, out string end)
    {
        start = end = "";
        var parts = Regex.Split(text.Trim(), @"\s*(?:-|–|—|\bto\b)\s*", RegexOptions.IgnoreCase);
        if (parts.Length != 2 || parts[0] == "" || parts[1] == "") return false;
        start = parts[0]; end = parts[1];
        return true;
    }

    private static int TimeToMinutes(string? hhmm) =>
        hhmm is { Length: 5 } ? int.Parse(hhmm[..2], CultureInfo.InvariantCulture) * 60 + int.Parse(hhmm[3..], CultureInfo.InvariantCulture) : -1;

    private static List<string> SortDays(List<string> days) =>
        days.Distinct().OrderBy(d => Array.IndexOf(DayLabels, d)).ToList();

    private static bool Eq(string a, string b) => string.Equals(a.Trim(), b.Trim(), StringComparison.OrdinalIgnoreCase);
    private static string Clip(string s, int max) { s = (s ?? "").Trim(); return s.Length > max ? s[..max] : s; }

    // ─────────────────────────────── duplicates + confirm ───────────────────────────────

    /// <summary>
    /// True when <paramref name="row"/> is already one of the student's classes:
    /// same course code (when both have one), otherwise same name and meeting pattern.
    /// </summary>
    public static bool IsDuplicate(ScheduleRow row, IEnumerable<ClassItem> existing) =>
        existing.Any(c =>
            (row.Code != "" && c.Code != "" && Eq(c.Code, row.Code)) ||
            (Eq(c.Name, row.Name) && (c.Start ?? "") == (row.Start ?? "") &&
             SortDays(c.Days ?? new()).SequenceEqual(SortDays(row.Days))));

    /// <summary>Flags rows that already exist as classes (for the preview).</summary>
    public static void MarkDuplicates(List<ScheduleRow> rows, IEnumerable<ClassItem> existing)
    {
        var list = existing.ToList();
        foreach (var r in rows) r.Duplicate = IsDuplicate(r, list);
    }

    /// <summary>
    /// Re-validates rows sent back from the (possibly edited) preview, then returns the
    /// DTOs to create plus the rows skipped and why. Never trusts the client's own flags.
    /// </summary>
    public static (List<ClassDto> ToCreate, List<ImportSkip> Skipped) PlanImport(
        IEnumerable<ScheduleRow>? rows, IEnumerable<ClassItem> existing)
    {
        var known = existing.ToList();
        var create = new List<ClassDto>();
        var skipped = new List<ImportSkip>();
        var used = known.Select(c => c.Color).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var palette = new[] { "#2F7DC4", "#2FA36B", "#7B5BC6", "#E7A700", "#D5484D", "#2BB3B3", "#E8743B", "#5566C6" };
        int colorIx = 0;

        foreach (var input in (rows ?? Enumerable.Empty<ScheduleRow>()).Take(MaxRows))
        {
            if (input is null) continue;
            var row = new ScheduleRow
            {
                Name = Clip(input.Name ?? "", 120), Code = Clip(input.Code ?? "", 40),
                Instructor = Clip(input.Instructor ?? "", 120), Location = Clip(input.Location ?? "", 120),
                Days = SortDays((input.Days ?? new()).Where(d => DayLabels.Contains(d)).ToList()),
                Start = string.IsNullOrWhiteSpace(input.Start) ? null : input.Start.Trim(),
                End = string.IsNullOrWhiteSpace(input.End) ? null : input.End.Trim(),
                Workload = Math.Clamp(input.Workload, 1, 5),
            };
            var label = row.Name != "" ? row.Name : "(unnamed)";
            if (row.Name == "") { skipped.Add(new ImportSkip(label, "Class name is required.")); continue; }
            if ((row.Start != null && !StudyPlanner.Time(row.Start, out _)) || (row.End != null && !StudyPlanner.Time(row.End, out _)))
            { skipped.Add(new ImportSkip(label, "Times must be HH:mm.")); continue; }
            if ((row.Start == null) != (row.End == null) ||
                (row.Start != null && TimeToMinutes(row.End) <= TimeToMinutes(row.Start)))
            { skipped.Add(new ImportSkip(label, "End time must be after start time.")); continue; }
            if (IsDuplicate(row, known)) { skipped.Add(new ImportSkip(label, "Already in your classes.")); continue; }

            // Pick an unused palette color so imported classes are easy to tell apart.
            string color = palette[colorIx % palette.Length];
            for (int k = 0; k < palette.Length; k++)
            {
                var candidate = palette[(colorIx + k) % palette.Length];
                if (!used.Contains(candidate)) { color = candidate; colorIx += k; break; }
            }
            colorIx++; used.Add(color);

            create.Add(new ClassDto(row.Name, row.Code, color, row.Instructor, row.Location,
                row.Days, row.Start, row.End, false, null, null, null, row.Workload));
            // Later rows in the same import are checked against the ones we're about to add.
            known.Add(new ClassItem { Name = row.Name, Code = row.Code, Days = row.Days, Start = row.Start, End = row.End, Color = color });
        }
        return (create, skipped);
    }
}

public sealed class ScheduleRow
{
    public int Line { get; set; }
    public string Name { get; set; } = "";
    public string Code { get; set; } = "";
    public List<string> Days { get; set; } = new();
    public string? Start { get; set; }
    public string? End { get; set; }
    public string Instructor { get; set; } = "";
    public string Location { get; set; } = "";
    public int Workload { get; set; } = 3;
    /// <summary>Preview only: this class already exists for the student.</summary>
    public bool Duplicate { get; set; }
    [System.Text.Json.Serialization.JsonIgnore] internal bool Invalid { get; set; }
}

public sealed class ScheduleParseResult
{
    public List<ScheduleRow> Rows { get; set; } = new();
    public List<string> Errors { get; set; } = new();
}

public sealed record ImportSkip(string Name, string Reason);
public sealed record SchedulePreviewRequest(string? FileName, string? Content, string? Base64 = null);
public sealed record ScheduleImportRequest(List<ScheduleRow>? Classes);
