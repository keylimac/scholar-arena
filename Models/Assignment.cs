using MongoDB.Bson.Serialization.Attributes;

namespace ScholarArena.Models;

// The assignment data model: an Assignment (stored in Mongo) and its Subtasks,
// plus AssignmentDto (the shape the browser sends). AssignmentStore owns the DB
// side; the /api/assignments endpoints map between DTO and stored doc.

// A checklist item inside an assignment. Id is generated so the client can
// tick individual boxes without reordering issues.
public class Subtask
{
    [BsonElement("id")]   public string Id { get; set; } = Guid.NewGuid().ToString("N");
    [BsonElement("text")] public string Text { get; set; } = "";
    [BsonElement("done")] public bool Done { get; set; }
}

// One assignment belonging to a student. Completing it pays a reward keyed on this
// doc's Id (see the /complete endpoint), which is what makes the payout one-time.
public class Assignment
{
    // Mongo's _id, surfaced as a string. Null until inserted, then the DB fills it.
    [BsonId]
    [BsonRepresentation(MongoDB.Bson.BsonType.ObjectId)]
    public string? Id { get; set; }

    [BsonElement("email")]       public string Email { get; set; } = "";  // owner (normalized) — every query filters on this
    [BsonElement("title")]       public string Title { get; set; } = "";
    [BsonElement("class")]       public string Class { get; set; } = "";     // class name (free text for now)
    [BsonElement("due")]         public string? Due { get; set; }            // yyyy-MM-dd
    [BsonElement("dueTime")]     public string? DueTime { get; set; }        // HH:mm
    [BsonElement("estimatedMinutes")] public int EstimatedMinutes { get; set; } = 60;
    [BsonElement("description")] public string Description { get; set; } = "";
    [BsonElement("subtasks")]    public List<Subtask> Subtasks { get; set; } = new();
    [BsonElement("reminder")]    public string Reminder { get; set; } = "none";
    [BsonElement("status")]      public string Status { get; set; } = "active";  // active | completed
    [BsonElement("createdAt")]   public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    [BsonElement("completedAt")] public DateTime? CompletedAt { get; set; }
}

// What the client sends to create/update an assignment.
public record AssignmentDto(string? Title, string? Class, string? Due, string? DueTime,
    string? Description, List<Subtask>? Subtasks, string? Reminder, int? EstimatedMinutes = null);
