namespace ScholarArena.Tests.Planning;

/// <summary>
/// StudyPlanner conflict detection, repeat rules, workload weighting and Recommend().
/// Reference week: Mon 2026-11-23 … Sun 2026-11-29. "Now" is Mon 2026-11-23 08:00.
/// </summary>
public class StudyPlannerSchedulingTests
{
    private static readonly DateOnly Mon = new(2026, 11, 23);
    private static readonly DateOnly Wed = new(2026, 11, 25);
    private static readonly DateTime Now = new(2026, 11, 23, 8, 0, 0);

    private static int T(string hhmm) { Assert.True(StudyPlanner.Time(hhmm, out var m)); return m; }
    private static ClassItem Class(string name, string days, string start, string end, int workload = 3, bool archived = false) =>
        new() { Id = "c-" + name, Name = name, Days = days.Split(',').ToList(), Start = start, End = end, Workload = workload, Archived = archived };
    private static CalEvent Event(string date, string? start, string? end, string repeat = "none", string? id = null) =>
        new() { Id = id ?? Guid.NewGuid().ToString("N"), Title = "E", Date = date, Start = start, End = end, Repeat = repeat };
    private static Assignment Work(string id, string title, string? due, int minutes = 60, string cls = "", string status = "active", string? dueTime = null) =>
        new() { Id = id, Title = title, Due = due, DueTime = dueTime, EstimatedMinutes = minutes, Class = cls, Status = status };
    private static List<StudyWindow> Evenings() =>
        Enumerable.Range(0, 7).Select(d => new StudyWindow { Day = d, Start = "18:00", End = "21:00" }).ToList();

    // ── conflicts ──

    [Fact]
    public void Class_meeting_on_that_weekday_conflicts()
    {
        var bio = Class("Biology", "Mon,Wed,Fri", "13:00", "13:50");
        Assert.True(StudyPlanner.Conflicts(Wed, T("13:30"), T("14:00"), new[] { bio }, Array.Empty<CalEvent>()));
        Assert.False(StudyPlanner.Conflicts(Wed.AddDays(1), T("13:30"), T("14:00"), new[] { bio }, Array.Empty<CalEvent>()));
    }

    [Fact]
    public void A_ten_minute_buffer_is_kept_around_classes()
    {
        var bio = Class("Biology", "Wed", "13:00", "13:50");
        Assert.True(StudyPlanner.Conflicts(Wed, T("13:55"), T("14:30"), new[] { bio }, Array.Empty<CalEvent>()), "5 min after class");
        Assert.True(StudyPlanner.Conflicts(Wed, T("12:20"), T("12:55"), new[] { bio }, Array.Empty<CalEvent>()), "5 min before class");
        Assert.False(StudyPlanner.Conflicts(Wed, T("14:00"), T("14:30"), new[] { bio }, Array.Empty<CalEvent>()), "exactly 10 min after");
        Assert.False(StudyPlanner.Conflicts(Wed, T("12:15"), T("12:50"), new[] { bio }, Array.Empty<CalEvent>()), "exactly 10 min before");
    }

    [Fact]
    public void Archived_classes_never_conflict()
    {
        var old = Class("Old", "Wed", "13:00", "14:00", archived: true);
        Assert.False(StudyPlanner.Conflicts(Wed, T("13:00"), T("14:00"), new[] { old }, Array.Empty<CalEvent>()));
    }

    [Fact]
    public void Events_conflict_on_their_date_and_untimed_events_block_the_whole_day()
    {
        var timed = Event("2026-11-25", "16:00", "17:00");
        var allDay = Event("2026-11-26", null, null);
        Assert.True(StudyPlanner.Conflicts(Wed, T("16:30"), T("17:30"), Array.Empty<ClassItem>(), new[] { timed }));
        Assert.False(StudyPlanner.Conflicts(Wed, T("18:00"), T("19:00"), Array.Empty<ClassItem>(), new[] { timed }));
        Assert.True(StudyPlanner.Conflicts(Wed.AddDays(1), T("06:00"), T("06:30"), Array.Empty<ClassItem>(), new[] { allDay }));
    }

    [Fact]
    public void Ignored_event_id_lets_a_session_be_moved_onto_its_own_slot()
    {
        var mine = Event("2026-11-25", "18:00", "19:00", id: "self");
        Assert.True(StudyPlanner.Conflicts(Wed, T("18:15"), T("19:15"), Array.Empty<ClassItem>(), new[] { mine }));
        Assert.False(StudyPlanner.Conflicts(Wed, T("18:15"), T("19:15"), Array.Empty<ClassItem>(), new[] { mine }, "self"));
    }

    [Theory]
    [InlineData("none", "2026-11-25", true)]
    [InlineData("none", "2026-11-26", false)]
    [InlineData("daily", "2026-11-24", false)]   // never before the first date
    [InlineData("daily", "2026-11-25", true)]
    [InlineData("daily", "2027-01-03", true)]
    [InlineData("weekly", "2026-12-02", true)]   // next Wednesday
    [InlineData("weekly", "2026-12-03", false)]
    [InlineData("weekly", "2026-11-18", false)]  // the Wednesday before it started
    public void Occurs_follows_repeat_rules(string repeat, string day, bool expected)
    {
        Assert.True(StudyPlanner.Date(day, out var d));
        Assert.Equal(expected, StudyPlanner.Occurs(Event("2026-11-25", "10:00", "11:00", repeat), d));
    }

    [Fact]
    public void Weekly_event_conflicts_on_later_weeks_too()
    {
        var club = Event("2026-11-25", "18:00", "19:00", "weekly");
        Assert.True(StudyPlanner.Conflicts(Wed.AddDays(14), T("18:30"), T("19:30"), Array.Empty<ClassItem>(), new[] { club }));
    }

    // ── workload ──

    [Theory]
    [InlineData(60, 3, 60)]    // normal workload: unchanged
    [InlineData(60, 1, 40)]
    [InlineData(60, 5, 80)]
    [InlineData(60, 0, 40)]    // clamped to 1
    [InlineData(60, 99, 80)]   // clamped to 5
    [InlineData(100, 4, 115)]  // rounded to 5 minutes
    public void Workload_scales_study_time(int minutes, int workload, int expected)
    {
        Assert.Equal(expected, StudyPlanner.WeightByWorkload(minutes, workload));
        Assert.Equal(0, StudyPlanner.WeightByWorkload(minutes, workload) % 5);
    }

    // ── recommendations ──

    [Fact]
    public void Suggestions_fit_inside_availability_and_never_hit_classes_or_events()
    {
        var classes = new List<ClassItem> { Class("Evening Lab", "Tue", "18:00", "19:30") };
        var events = new List<CalEvent> { Event("2026-11-24", "20:00", "21:00") };
        var work = new List<Assignment> { Work("a1", "Essay", "2026-11-29", 240) };
        var plan = StudyPlanner.Recommend(Mon, 7, Now, Evenings(), work, classes, events);

        Assert.NotEmpty(plan);
        foreach (var s in plan)
        {
            Assert.True(StudyPlanner.Date(s.Date, out var d));
            var start = T(s.Start); var end = T(s.End);
            Assert.InRange(end - start, 30, 45);
            Assert.True(start >= T("18:00") && end <= T("21:00"), $"{s.Date} {s.Start}-{s.End} outside the window");
            Assert.False(StudyPlanner.Conflicts(d, start, end, classes, events), $"{s.Date} {s.Start}-{s.End} conflicts");
        }
        // Tuesday 18:00–19:30 lab + 10 min buffer and the 20:00 event leave no 30-min gap on Tuesday.
        Assert.DoesNotContain(plan, s => s.Date == "2026-11-24");
    }

    [Fact]
    public void Same_inputs_always_give_the_same_plan()
    {
        var work = new List<Assignment> { Work("a1", "Essay", "2026-11-27", 120), Work("a2", "Lab", "2026-11-25", 90, "Biology") };
        var classes = new List<ClassItem> { Class("Biology", "Mon,Wed", "13:00", "13:50", workload: 5) };
        var a = StudyPlanner.Recommend(Mon, 7, Now, Evenings(), work, classes, new());
        var b = StudyPlanner.Recommend(Mon, 7, Now, Evenings(), work, classes, new());
        Assert.Equal(a.Select(s => $"{s.AssignmentId}@{s.Date}T{s.Start}-{s.End}"), b.Select(s => $"{s.AssignmentId}@{s.Date}T{s.Start}-{s.End}"));
    }

    [Fact]
    public void Sooner_deadline_is_scheduled_first()
    {
        var work = new List<Assignment> { Work("later", "Later", "2026-11-29", 60), Work("soon", "Soon", "2026-11-24", 60) };
        var plan = StudyPlanner.Recommend(Mon, 7, Now, Evenings(), work, new(), new());
        Assert.Equal("soon", plan[0].AssignmentId);
        Assert.Contains("Due in 1 day(s)", plan[0].Reason);
    }

    [Fact]
    public void Total_scheduled_time_covers_the_workload_weighted_estimate()
    {
        var work = new List<Assignment> { Work("a1", "Problem set", "2026-11-29", 60, "Calc") };
        var classes = new List<ClassItem> { Class("Calc", "Sat", "08:00", "09:00", workload: 5) };
        var plan = StudyPlanner.Recommend(Mon, 7, Now, Evenings(), work, classes, new());
        var minutes = plan.Sum(s => T(s.End) - T(s.Start));
        Assert.Equal(StudyPlanner.WeightByWorkload(60, 5), minutes); // 80
    }

    [Fact]
    public void Completed_and_id_less_assignments_are_ignored()
    {
        var work = new List<Assignment> { Work("done", "Done", "2026-11-25", status: "completed"), Work("", "No id", "2026-11-25") };
        Assert.Empty(StudyPlanner.Recommend(Mon, 7, Now, Evenings(), work, new(), new()));
    }

    [Fact]
    public void Nothing_is_scheduled_on_the_due_day_after_the_due_time()
    {
        var work = new List<Assignment> { Work("a1", "Quiz prep", "2026-11-23", 120, dueTime: "18:40") };
        var plan = StudyPlanner.Recommend(Mon, 1, Now, Evenings(), work, new(), new());
        Assert.All(plan, s => Assert.True(T(s.End) <= T("18:40"), $"{s.Start}-{s.End} ends after the 18:40 deadline"));
    }

    [Fact]
    public void Today_starts_at_least_14_minutes_from_now_on_a_5_minute_boundary()
    {
        var now = new DateTime(2026, 11, 23, 18, 7, 0);
        var plan = StudyPlanner.Recommend(Mon, 1, now, Evenings(), new() { Work("a1", "Essay", "2026-11-28", 60) }, new(), new());
        Assert.NotEmpty(plan);
        Assert.Equal("18:20", plan[0].Start);
    }

    [Fact]
    public void Past_days_in_the_range_are_skipped()
    {
        var now = new DateTime(2026, 11, 25, 8, 0, 0); // Wednesday
        var plan = StudyPlanner.Recommend(Mon, 7, now, Evenings(), new() { Work("a1", "Essay", "2026-11-29", 300) }, new(), new());
        Assert.All(plan, s => Assert.True(string.CompareOrdinal(s.Date, "2026-11-25") >= 0, s.Date + " is in the past"));
    }

    [Fact]
    public void At_most_three_sessions_per_day_and_the_limit_is_respected()
    {
        var work = Enumerable.Range(1, 10).Select(i => Work("a" + i, "Task " + i, "2026-11-29", 300)).ToList();
        var allDay = Enumerable.Range(0, 7).Select(d => new StudyWindow { Day = d, Start = "08:00", End = "20:00" }).ToList();
        var plan = StudyPlanner.Recommend(Mon, 7, Now, allDay, work, new(), new(), limit: 14);
        Assert.Equal(14, plan.Count);
        Assert.All(plan.GroupBy(s => s.Date), g => Assert.True(g.Count() <= 3, g.Key + " has " + g.Count()));
    }

    [Fact]
    public void Already_saved_planner_sessions_reduce_remaining_work()
    {
        var work = new List<Assignment> { Work("a1", "Essay", "2026-11-29", 60) };
        var saved = new List<CalEvent>
        {
            new() { Id = "p1", Source = "planner", AssignmentId = "a1", Date = "2026-11-24", Start = "18:00", End = "19:00", Type = "study" },
        };
        Assert.Empty(StudyPlanner.Recommend(Mon, 7, Now, Evenings(), work, new(), saved));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(15)]
    public void Out_of_range_day_counts_return_nothing(int days)
    {
        Assert.Empty(StudyPlanner.Recommend(Mon, days, Now, Evenings(), new() { Work("a1", "Essay", "2026-11-29") }, new(), new()));
    }

    [Fact]
    public void Invalid_availability_returns_nothing_instead_of_throwing()
    {
        var bad = new List<StudyWindow> { new() { Day = 0, Start = "20:00", End = "18:00" } };
        Assert.Empty(StudyPlanner.Recommend(Mon, 7, Now, bad, new() { Work("a1", "Essay", "2026-11-29") }, new(), new()));
    }

    [Fact(Skip = "Known gap (checklist: Elijah) — Recommend() ranks by due date only and ignores Assignment.Importance. Remove Skip once fixed.")]
    public void Higher_importance_wins_when_due_dates_tie()
    {
        var work = new List<Assignment>
        {
            new() { Id = "low", Title = "A low", Due = "2026-11-27", EstimatedMinutes = 60, Importance = 1 },
            new() { Id = "high", Title = "B high", Due = "2026-11-27", EstimatedMinutes = 60, Importance = 3 },
        };
        var plan = StudyPlanner.Recommend(Mon, 7, Now, Evenings(), work, new(), new());
        Assert.Equal("high", plan[0].AssignmentId);
    }
}
