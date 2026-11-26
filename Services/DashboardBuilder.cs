using System.Globalization;
using ScholarArena.Models;
using ScholarArena.Models.ViewModels;

namespace ScholarArena.Services;

/// <summary>
/// Builds the <see cref="DashboardViewModel"/> from data already loaded from
/// <see cref="ClassStore"/>, <see cref="AssignmentStore"/> and <see cref="EventStore"/>.
/// Pure and deterministic (the caller passes the student's local "now"), so it is unit tested
/// without MongoDB.
/// </summary>
public static class DashboardBuilder
{
    public const int DefaultDays = 7;
    public const int MaxDays = 31;
    public const int TimelineLimit = 15;

    private static readonly string[] DayLabels = { "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun" };

    public static DashboardViewModel Build(DateTime localNow, int days,
        IEnumerable<ClassItem> classes, IEnumerable<Assignment> assignments, IEnumerable<CalEvent> events)
    {
        days = Math.Clamp(days, 1, MaxDays);
        var today = DateOnly.FromDateTime(localNow);
        var lastDay = today.AddDays(days - 1);
        var nowMin = localNow.Hour * 60 + localNow.Minute;

        var classList = classes.ToList();
        var colorByName = classList
            .Where(c => !string.IsNullOrWhiteSpace(c.Name))
            .GroupBy(c => c.Name.Trim(), StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.First().Color, StringComparer.OrdinalIgnoreCase);
        string ColorFor(string? cls) =>
            cls != null && colorByName.TryGetValue(cls.Trim(), out var col) ? col : "";

        var vm = new DashboardViewModel { Today = Iso(today), Days = days };

        // ── upcoming class meetings ──
        foreach (var c in classList.Where(c => !c.Archived && c.Days is { Count: > 0 }))
        {
            for (var d = today; d <= lastDay; d = d.AddDays(1))
            {
                if (!c.Days.Contains(DayLabels[((int)d.DayOfWeek + 6) % 7])) continue;
                bool hasStart = StudyPlanner.Time(c.Start, out var s);
                bool hasEnd = StudyPlanner.Time(c.End, out var e);
                bool inProgress = false;
                if (d == today && hasStart)
                {
                    var finish = hasEnd ? e : s;
                    if (finish <= nowMin) continue;                 // already over today
                    inProgress = s <= nowMin && nowMin < finish;
                }
                vm.Classes.Add(new DashboardClassMeeting
                {
                    ClassId = c.Id ?? "", Name = c.Name, Code = c.Code, Color = c.Color, Location = c.Location,
                    Date = Iso(d), Start = hasStart ? c.Start : null, End = hasEnd ? c.End : null, InProgress = inProgress,
                });
            }
        }
        vm.Classes = vm.Classes.OrderBy(m => m.Date, StringComparer.Ordinal)
            .ThenBy(m => m.Start ?? "99:99", StringComparer.Ordinal).ThenBy(m => m.Name).ToList();

        // ── assignments: overdue + due inside the range, unfinished only ──
        foreach (var a in assignments)
        {
            if (a.Status == "completed" || !StudyPlanner.Date(a.Due, out var due)) continue;
            if (due > lastDay) continue;
            bool overdue = due < today ||
                (due == today && StudyPlanner.Time(a.DueTime, out var dt) && dt < nowMin);
            vm.Assignments.Add(new DashboardAssignment
            {
                Id = a.Id ?? "", Title = a.Title, Class = a.Class, Color = ColorFor(a.Class),
                Due = a.Due!, DueTime = a.DueTime, DaysUntilDue = due.DayNumber - today.DayNumber, Overdue = overdue,
                Importance = a.Importance, EstimatedMinutes = a.EstimatedMinutes,
                SubtasksDone = a.Subtasks.Count(s => s.Done), SubtasksTotal = a.Subtasks.Count,
            });
        }
        vm.Assignments = vm.Assignments.OrderBy(a => a.Due, StringComparer.Ordinal)
            .ThenBy(a => a.DueTime ?? "99:99", StringComparer.Ordinal)
            .ThenByDescending(a => a.Importance).ThenBy(a => a.Title).ToList();

        // ── study sessions: "study" calendar events (planner or manual), repeats expanded ──
        foreach (var e in events.Where(e => e.Type == "study" || e.Source == "planner"))
        {
            bool hasStart = StudyPlanner.Time(e.Start, out var s);
            bool hasEnd = StudyPlanner.Time(e.End, out var en);
            for (var d = today; d <= lastDay; d = d.AddDays(1))
            {
                if (!StudyPlanner.Occurs(e, d)) continue;
                if (d == today && hasEnd && en <= nowMin) continue;   // already finished
                vm.StudySessions.Add(new DashboardStudySession
                {
                    Id = e.Id ?? "", Title = e.Title, Class = e.Class, Color = ColorFor(e.Class),
                    AssignmentId = e.AssignmentId, Date = Iso(d),
                    Start = hasStart ? e.Start : null, End = hasEnd ? e.End : null,
                    Minutes = hasStart && hasEnd && en > s ? en - s : 0, Source = e.Source,
                });
            }
        }
        vm.StudySessions = vm.StudySessions.OrderBy(s => s.Date, StringComparer.Ordinal)
            .ThenBy(s => s.Start ?? "99:99", StringComparer.Ordinal).ToList();

        // ── summary ──
        var todayIso = Iso(today);
        vm.Summary = new DashboardSummary
        {
            ClassesToday = vm.Classes.Count(m => m.Date == todayIso),
            AssignmentsDueToday = vm.Assignments.Count(a => a.Due == todayIso && !a.Overdue),
            AssignmentsDueThisRange = vm.Assignments.Count(a => !a.Overdue),
            OverdueAssignments = vm.Assignments.Count(a => a.Overdue),
            StudySessionsPlanned = vm.StudySessions.Count,
            StudyMinutesPlanned = vm.StudySessions.Sum(s => s.Minutes),
        };

        // ── merged timeline: overdue work first, then everything by date/time ──
        var feed = new List<DashboardItem>();
        feed.AddRange(vm.Classes.Select(m => new DashboardItem
        {
            Kind = "class", Id = m.ClassId, Title = m.Name,
            Subtitle = Join(m.Code, m.Location), Color = m.Color, Date = m.Date, Time = m.Start,
        }));
        feed.AddRange(vm.Assignments.Select(a => new DashboardItem
        {
            Kind = "assignment", Id = a.Id, Title = a.Title, Subtitle = a.Class, Color = a.Color,
            Date = a.Due, Time = a.DueTime, Overdue = a.Overdue,
        }));
        feed.AddRange(vm.StudySessions.Select(s => new DashboardItem
        {
            Kind = "study", Id = s.Id, Title = s.Title, Subtitle = s.Class, Color = s.Color, Date = s.Date, Time = s.Start,
        }));
        vm.Timeline = feed
            .OrderByDescending(i => i.Overdue)
            .ThenBy(i => i.Date, StringComparer.Ordinal)
            .ThenBy(i => i.Time ?? "99:99", StringComparer.Ordinal)
            .ThenBy(i => KindOrder(i.Kind))
            .Take(TimelineLimit).ToList();

        return vm;
    }

    private static int KindOrder(string k) => k switch { "class" => 0, "study" => 1, _ => 2 };
    private static string Iso(DateOnly d) => d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
    private static string Join(params string[] parts) => string.Join(" · ", parts.Where(p => !string.IsNullOrWhiteSpace(p)));
}
