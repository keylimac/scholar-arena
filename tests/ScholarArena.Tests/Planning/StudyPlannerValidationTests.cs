namespace ScholarArena.Tests.Planning;

/// <summary>StudyPlanner parsing and validation: HH:mm, yyyy-MM-dd, availability windows, session length.</summary>
public class StudyPlannerValidationTests
{
    [Theory]
    [InlineData("00:00", 0)]
    [InlineData("09:05", 545)]
    [InlineData("12:30", 750)]
    [InlineData("23:59", 1439)]
    public void Time_parses_strict_HH_mm(string text, int minutes)
    {
        Assert.True(StudyPlanner.Time(text, out var m));
        Assert.Equal(minutes, m);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("9:05")]     // must be zero-padded
    [InlineData("24:00")]
    [InlineData("12:60")]
    [InlineData("-1:00")]
    [InlineData("12-30")]
    [InlineData("12:3")]
    [InlineData("ab:cd")]
    [InlineData("12:30:00")]
    [InlineData("9am")]
    public void Time_rejects_anything_else(string? text)
    {
        Assert.False(StudyPlanner.Time(text, out _));
    }

    [Theory]
    [InlineData(0, "00:00")]
    [InlineData(545, "09:05")]
    [InlineData(1439, "23:59")]
    public void Clock_is_the_inverse_of_Time(int minutes, string text)
    {
        Assert.Equal(text, StudyPlanner.Clock(minutes));
        Assert.True(StudyPlanner.Time(StudyPlanner.Clock(minutes), out var back));
        Assert.Equal(minutes, back);
    }

    [Theory]
    [InlineData("2026-11-25", true)]
    [InlineData("2028-02-29", true)]
    [InlineData("2026-02-29", false)]
    [InlineData("2026-13-01", false)]
    [InlineData("11/25/2026", false)]
    [InlineData("2026-11-25T10:00", false)]
    [InlineData("", false)]
    [InlineData(null, false)]
    public void Date_accepts_only_real_iso_dates(string? text, bool ok)
    {
        Assert.Equal(ok, StudyPlanner.Date(text, out _));
    }

    private static StudyWindow W(int day, string start, string end) => new() { Day = day, Start = start, End = end };

    [Fact]
    public void Valid_windows_pass()
    {
        Assert.Null(StudyPlanner.ValidateWindows(new() { W(0, "18:00", "20:00"), W(0, "08:00", "09:00"), W(6, "10:00", "22:00") }));
        Assert.Null(StudyPlanner.ValidateWindows(new()));
    }

    [Fact]
    public void Back_to_back_windows_on_the_same_day_are_allowed()
    {
        Assert.Null(StudyPlanner.ValidateWindows(new() { W(2, "09:00", "10:00"), W(2, "10:00", "11:00") }));
    }

    [Fact]
    public void Overlapping_windows_on_the_same_day_are_rejected_regardless_of_order()
    {
        Assert.Contains("overlap", StudyPlanner.ValidateWindows(new() { W(2, "10:00", "12:00"), W(2, "09:00", "10:30") }));
    }

    [Fact]
    public void Even_a_one_minute_overlap_is_rejected()
    {
        Assert.NotNull(StudyPlanner.ValidateWindows(new() { W(4, "09:00", "10:00"), W(4, "09:59", "11:00") }));
    }

    [Fact]
    public void Same_times_on_different_days_do_not_overlap()
    {
        Assert.Null(StudyPlanner.ValidateWindows(new() { W(1, "10:00", "12:00"), W(3, "10:00", "12:00") }));
    }

    [Theory]
    [InlineData(-1, "09:00", "10:00")]
    [InlineData(7, "09:00", "10:00")]
    [InlineData(0, "9:00", "10:00")]
    [InlineData(0, "10:00", "09:00")]
    [InlineData(0, "09:00", "09:29")]   // shorter than 30 minutes
    [InlineData(0, "06:00", "18:01")]   // longer than 12 hours
    public void Bad_windows_are_rejected(int day, string start, string end)
    {
        Assert.NotNull(StudyPlanner.ValidateWindows(new() { W(day, start, end) }));
    }

    [Fact]
    public void Exactly_30_minutes_and_exactly_12_hours_are_allowed()
    {
        Assert.Null(StudyPlanner.ValidateWindows(new() { W(0, "09:00", "09:30"), W(1, "06:00", "18:00") }));
    }

    [Fact]
    public void Null_list_null_entries_and_more_than_42_windows_are_rejected()
    {
        Assert.NotNull(StudyPlanner.ValidateWindows(null));
        Assert.NotNull(StudyPlanner.ValidateWindows(new() { null! }));
        var many = Enumerable.Range(0, 43).Select(i => W(i % 7, StudyPlanner.Clock(i / 7 * 60), StudyPlanner.Clock(i / 7 * 60 + 30))).ToList();
        Assert.NotNull(StudyPlanner.ValidateWindows(many));
        Assert.Null(StudyPlanner.ValidateWindows(many.Take(42).ToList()));
    }

    [Theory]
    [InlineData("2026-11-25", "18:00", "18:30", true)]
    [InlineData("2026-11-25", "18:00", "20:00", true)]
    [InlineData("2026-11-25", "18:00", "18:29", false)]
    [InlineData("2026-11-25", "18:00", "20:01", false)]
    [InlineData("2026-11-25", "18:00", "17:00", false)]
    [InlineData("2026-02-30", "18:00", "19:00", false)]
    [InlineData("2026-11-25", "6pm", "19:00", false)]
    [InlineData(null, "18:00", "19:00", false)]
    public void Sessions_must_be_30_to_120_minutes_on_a_real_date(string? date, string start, string end, bool ok)
    {
        Assert.Equal(ok, StudyPlanner.ValidSession(new PlannedSessionRequest("a1", date, start, end), out var error));
        Assert.Equal(ok, error == "");
    }
}
