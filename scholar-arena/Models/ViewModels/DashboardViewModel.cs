namespace ScholarArena.Models.ViewModels;

/// <summary>
/// Everything the Dashboard's "Coming up" section needs, aggregated from the class,
/// assignment and calendar-event stores. Built by <c>Services.DashboardBuilder</c>;
/// returned as JSON from GET /api/dashboard.
/// All dates/times are in the student's local time (the browser sends its local "now").
/// </summary>
public sealed class DashboardViewModel
{
    /// <summary>Local date the view was built for (yyyy-MM-dd).</summary>
    public string Today { get; set; } = "";
    /// <summary>How many days ahead (including today) the lists cover.</summary>
    public int Days { get; set; }

    /// <summary>Class meetings from now until the end of the range, soonest first.</summary>
    public List<DashboardClassMeeting> Classes { get; set; } = new();
    /// <summary>Unfinished assignments that are overdue or due inside the range, soonest first.</summary>
    public List<DashboardAssignment> Assignments { get; set; } = new();
    /// <summary>Study sessions (planner-saved or manual "study" events) still to come, soonest first.</summary>
    public List<DashboardStudySession> StudySessions { get; set; } = new();
    /// <summary>All three lists merged into one chronological feed (capped).</summary>
    public List<DashboardItem> Timeline { get; set; } = new();

    public DashboardSummary Summary { get; set; } = new();
}

public sealed class DashboardSummary
{
    public int ClassesToday { get; set; }
    public int AssignmentsDueToday { get; set; }
    public int AssignmentsDueThisRange { get; set; }
    public int OverdueAssignments { get; set; }
    public int StudySessionsPlanned { get; set; }
    public int StudyMinutesPlanned { get; set; }
}

public sealed class DashboardClassMeeting
{
    public string ClassId { get; set; } = "";
    public string Name { get; set; } = "";
    public string Code { get; set; } = "";
    public string Color { get; set; } = "";
    public string Location { get; set; } = "";
    public string Date { get; set; } = "";     // yyyy-MM-dd
    public string? Start { get; set; }          // HH:mm
    public string? End { get; set; }
    public bool InProgress { get; set; }
}

public sealed class DashboardAssignment
{
    public string Id { get; set; } = "";
    public string Title { get; set; } = "";
    public string Class { get; set; } = "";
    public string Color { get; set; } = "";     // matching class color, "" if the class isn't found
    public string Due { get; set; } = "";       // yyyy-MM-dd
    public string? DueTime { get; set; }
    public int DaysUntilDue { get; set; }       // negative = overdue
    public bool Overdue { get; set; }
    public int Importance { get; set; }
    public int EstimatedMinutes { get; set; }
    public int SubtasksDone { get; set; }
    public int SubtasksTotal { get; set; }
}

public sealed class DashboardStudySession
{
    public string Id { get; set; } = "";
    public string Title { get; set; } = "";
    public string Class { get; set; } = "";
    public string Color { get; set; } = "";
    public string? AssignmentId { get; set; }
    public string Date { get; set; } = "";
    public string? Start { get; set; }
    public string? End { get; set; }
    public int Minutes { get; set; }
    public string Source { get; set; } = "";    // planner | manual
}

/// <summary>One entry in the merged timeline. Kind = class | assignment | study.</summary>
public sealed class DashboardItem
{
    public string Kind { get; set; } = "";
    public string Id { get; set; } = "";
    public string Title { get; set; } = "";
    public string Subtitle { get; set; } = "";
    public string Color { get; set; } = "";
    public string Date { get; set; } = "";
    public string? Time { get; set; }
    public bool Overdue { get; set; }
}
