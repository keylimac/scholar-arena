using System.Globalization;
using ScholarArena.Models;

namespace ScholarArena.Services;

/// <summary>
/// Deterministic, offline planner: respects weekly availability, recurring class
/// meetings, existing calendar events, deadlines, and per-assignment estimated effort.
/// Suggestions are only saved when the student accepts them.
/// </summary>
public static class StudyPlanner
{
    public static bool Time(string? value, out int minutes)
    {
        minutes = 0;
        if (value is null || value.Length != 5 || value[2] != ':' ||
            !int.TryParse(value[..2], out var h) || !int.TryParse(value[3..], out var m) ||
            h < 0 || h > 23 || m < 0 || m > 59) return false;
        minutes = h * 60 + m;
        return true;
    }

    public static string Clock(int minutes) => $"{minutes / 60:00}:{minutes % 60:00}";
    public static bool Date(string? value, out DateOnly date) => DateOnly.TryParseExact(
        value, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out date);

    public static string? ValidateWindows(List<StudyWindow>? windows)
    {
        if (windows is null || windows.Count > 42) return "Provide no more than 42 availability windows.";
        foreach (var w in windows)
            if (w is null || w.Day < 0 || w.Day > 6 || !Time(w.Start, out var s) ||
                !Time(w.End, out var e) || e - s < 30 || e - s > 720)
                return "Each window needs a weekday and valid start/end times (30 minutes to 12 hours).";
        foreach (var group in windows.GroupBy(w => w.Day))
        {
            var lastEnd = -1;
            foreach (var w in group.OrderBy(w => w.Start, StringComparer.Ordinal))
            {
                Time(w.Start, out var s); Time(w.End, out var e);
                if (s < lastEnd) return "Availability windows on the same day cannot overlap.";
                lastEnd = e;
            }
        }
        return null;
    }

    public static bool ValidSession(PlannedSessionRequest request, out string error)
    {
        error = "";
        if (!Date(request.Date, out _) || !Time(request.Start, out var s) ||
            !Time(request.End, out var e) || e - s < 30 || e - s > 120)
        {
            error = "Choose a valid date and a study session between 30 and 120 minutes.";
            return false;
        }
        return true;
    }

    // Blocked by existing events (including repeated events) or course meetings.
    // Personal all-day events reserve the whole day; a 10-minute gap prevents back-to-back conflicts.
    public static bool Conflicts(DateOnly date, int start, int end,
        IEnumerable<ClassItem> classes, IEnumerable<CalEvent> events, string? ignoreEventId = null)
    {
        var wd = ((int)date.DayOfWeek + 6) % 7;
        string label = new[] { "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun" }[wd];
        foreach (var c in classes)
        {
            if (c.Archived || !(c.Days?.Contains(label) ?? false)) continue;
            if (Time(c.Start, out var a) && Time(c.End, out var b) && Overlap(start, end, a, b)) return true;
        }
        foreach (var e in events)
        {
            if ((ignoreEventId is not null && e.Id == ignoreEventId) || !Occurs(e, date)) continue;
            if (!Time(e.Start, out var a) || !Time(e.End, out var b)) return true;
            if (Overlap(start, end, a, b)) return true;
        }
        return false;
    }

    private static bool Overlap(int start, int end, int a, int b) => start < b + 10 && end > a - 10;

    private static bool Occurs(CalEvent e, DateOnly date)
    {
        if (!Date(e.Date, out var first) || date < first) return false;
        return e.Repeat switch
        {
            "daily" => true,
            "weekly" => first.DayOfWeek == date.DayOfWeek,
            _ => first == date
        };
    }

    // workload 3 is normal, lower gets less time and higher gets more
    public static int WeightByWorkload(int minutes, int workload) =>
        (int)Math.Round(minutes * (0.5 + Math.Clamp(workload, 1, 5) / 6.0) / 5.0) * 5;

    private sealed class WorkItem
    {
        public Assignment A { get; init; } = null!;
        public int Left { get; set; }
        public DateOnly? Deadline { get; init; }
        public int DueMinute { get; init; } = 1439;
        public int Scheduled { get; set; }
    }

    public static List<StudySuggestion> Recommend(DateOnly first, int days, DateTime localNow,
        List<StudyWindow> windows, List<Assignment> assignments, List<ClassItem> classes,
        List<CalEvent> events, int limit = 14)
    {
        var plan = new List<StudySuggestion>();
        if (ValidateWindows(windows) is not null || days < 1 || days > 14 || limit < 1) return plan;
        var tasks = assignments.Where(a => a.Status != "completed" && !string.IsNullOrWhiteSpace(a.Id))
            .Select(a =>
            {
                Date(a.Due, out var deadline);
                var hasDeadline = Date(a.Due, out _);
                Time(a.DueTime, out var minute);
                return new WorkItem
                {
                    A = a, Deadline = hasDeadline ? deadline : null,
                    DueMinute = a.DueTime is null || !Time(a.DueTime, out _) ? 1439 : minute,
                    Left = WeightByWorkload(a.EstimatedMinutes <= 0 ? Math.Max(60, (a.Subtasks?.Count(s => !s.Done) ?? 0) * 30) : a.EstimatedMinutes,
                        classes.FirstOrDefault(c => !c.Archived && string.Equals(c.Name, a.Class, StringComparison.OrdinalIgnoreCase))?.Workload ?? 3)
                };
            }).ToList();
        // Already-saved planner sessions count against workload, so regeneration does not repeat them.
        foreach (var e in events.Where(e => e.Source == "planner" && e.AssignmentId is not null &&
                     Date(e.Date, out var date) && date >= DateOnly.FromDateTime(localNow)))
        {
            var task = tasks.FirstOrDefault(x => x.A.Id == e.AssignmentId);
            if (task is not null && Time(e.Start, out var s) && Time(e.End, out var end))
                task.Left = Math.Max(0, task.Left - Math.Max(0, end - s));
        }
        var occupied = new List<CalEvent>(events);
        var nowDate = DateOnly.FromDateTime(localNow);
        for (var offset = 0; offset < days && plan.Count < limit; offset++)
        {
            var day = first.AddDays(offset);
            var dayIndex = ((int)day.DayOfWeek + 6) % 7;
            var countForDay = 0;
            foreach (var w in windows.Where(w => w.Day == dayIndex).OrderBy(w => w.Start, StringComparer.Ordinal))
            {
                Time(w.Start, out var from); Time(w.End, out var until);
                if (day < nowDate) continue;
                if (day == nowDate) from = Math.Max(from, ((localNow.Hour * 60 + localNow.Minute + 14) / 5) * 5);
                // 5-minute search increments ensure free gaps aren't missed.
                for (var begin = from; begin + 30 <= until && countForDay < 3 && plan.Count < limit; begin += 5)
                {
                    // Overdue work (deadline before `day`, whether that happened before
                    // this plan started or partway through it) stays eligible so it keeps
                    // getting suggested until it's done, not dropped once its due date passes.
                    var eligible = tasks.Where(t => t.Left > 0 &&
                        (t.Deadline != day || begin + 30 <= t.DueMinute)).ToList();
                    if (eligible.Count == 0) break;
                    var task = eligible.OrderBy(t => t.Deadline is null ? 9999 :
                            Math.Max(0, t.Deadline.Value.DayNumber - day.DayNumber))
                        .ThenByDescending(t => t.Left)
                        .ThenBy(t => t.Scheduled)
                        .ThenBy(t => t.A.Title, StringComparer.OrdinalIgnoreCase).First();
                    int duration = Math.Min(45, until - begin);
                    duration = Math.Min(duration, Math.Max(30, task.Left));
                    if (task.Deadline == day) duration = Math.Min(duration, task.DueMinute - begin);
                    if (duration < 30 || Conflicts(day, begin, begin + duration, classes, occupied)) continue;
                    var dueIn = task.Deadline is null ? "No due date" :
                        task.Deadline.Value < day ? "Overdue" :
                        task.Deadline.Value == day ? "Due today" :
                        $"Due in {task.Deadline.Value.DayNumber - day.DayNumber} day(s)";
                    plan.Add(new StudySuggestion
                    {
                        AssignmentId = task.A.Id!, Title = task.A.Title, Class = task.A.Class,
                        Date = day.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                        Start = Clock(begin), End = Clock(begin + duration),
                        Reason = $"{dueIn}; {task.Left} min of estimated work remaining"
                    });
                    occupied.Add(new CalEvent { Date = day.ToString("yyyy-MM-dd"),
                        Start = Clock(begin), End = Clock(begin + duration), Type = "study" });
                    task.Left = Math.Max(0, task.Left - duration);
                    task.Scheduled++;
                    countForDay++;
                    begin += duration + 5; // leave a 10 minute buffer before searching again
                }
            }
        }
        return plan;
    }
}
