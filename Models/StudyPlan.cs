using MongoDB.Bson.Serialization.Attributes;

namespace ScholarArena.Models;

// Day is ISO weekday: Monday=0 ... Sunday=6. Times are student-local HH:mm.
public sealed class StudyWindow
{
    [BsonElement("day")] public int Day { get; set; }
    [BsonElement("start")] public string Start { get; set; } = "";
    [BsonElement("end")] public string End { get; set; } = "";
}

public sealed class StudyAvailability
{
    [BsonId] public string Email { get; set; } = "";
    [BsonElement("windows")] public List<StudyWindow> Windows { get; set; } = new();
}

public sealed class StudySuggestion
{
    public string AssignmentId { get; set; } = "";
    public string Title { get; set; } = "";
    public string Class { get; set; } = "";
    public string Date { get; set; } = "";
    public string Start { get; set; } = "";
    public string End { get; set; } = "";
    public string Reason { get; set; } = "";
}

public record AvailabilityRequest(List<StudyWindow>? Windows);
public record RecommendationsRequest(string? StartDate, int? Days, string? LocalNow);
public record PlannedSessionRequest(string? AssignmentId, string? Date, string? Start, string? End);
