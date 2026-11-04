using MongoDB.Bson.Serialization.Attributes;

namespace ScholarArena.Models;

// A user-created calendar event. Assignment due dates and class meetings are
// derived on the client from assignments/classes — only custom events live here.
public class CalEvent
{
    [BsonId]
    [BsonRepresentation(MongoDB.Bson.BsonType.ObjectId)]
    public string? Id { get; set; }

    [BsonElement("email")]    public string Email { get; set; } = "";
    [BsonElement("title")]    public string Title { get; set; } = "";
    [BsonElement("type")]     public string Type { get; set; } = "event";  // event|study|exam|personal
    [BsonElement("class")]    public string Class { get; set; } = "";
    [BsonElement("date")]     public string Date { get; set; } = "";        // yyyy-MM-dd
    [BsonElement("start")]    public string? Start { get; set; }            // HH:mm
    [BsonElement("end")]      public string? End { get; set; }
    [BsonElement("repeat")]   public string Repeat { get; set; } = "none";  // none|daily|weekly
    [BsonElement("reminder")] public string Reminder { get; set; } = "none";
    [BsonElement("source")]   public string Source { get; set; } = "manual"; // manual | planner
    [BsonElement("assignmentId")] public string? AssignmentId { get; set; }
    [BsonElement("notes")]    public string Notes { get; set; } = "";
}

public record EventDto(string? Title, string? Type, string? Class, string? Date,
    string? Start, string? End, string? Repeat, string? Reminder, string? Notes);
