using MongoDB.Bson.Serialization.Attributes;

namespace ScholarArena.Models;

public class Subtask
{
    [BsonElement("id")]   public string Id { get; set; } = Guid.NewGuid().ToString("N");
    [BsonElement("text")] public string Text { get; set; } = "";
    [BsonElement("done")] public bool Done { get; set; }
}

public class Assignment
{
    [BsonId]
    [BsonRepresentation(MongoDB.Bson.BsonType.ObjectId)]
    public string? Id { get; set; }

    [BsonElement("email")]       public string Email { get; set; } = "";  // owner, normalized
    [BsonElement("title")]       public string Title { get; set; } = "";
    [BsonElement("class")]       public string Class { get; set; } = "";     // class name (free text for now)
    [BsonElement("due")]         public string? Due { get; set; }            // yyyy-MM-dd
    [BsonElement("dueTime")]     public string? DueTime { get; set; }        // HH:mm
    [BsonElement("description")] public string Description { get; set; } = "";
    [BsonElement("subtasks")]    public List<Subtask> Subtasks { get; set; } = new();
    [BsonElement("reminder")]    public string Reminder { get; set; } = "none";
    [BsonElement("estimatedMinutes")] public int EstimatedMinutes { get; set; } = 60;
    [BsonElement("importance")]  public int Importance { get; set; } = 2;        // 1-3
    [BsonElement("status")]      public string Status { get; set; } = "active";  // active | completed
    [BsonElement("createdAt")]   public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    [BsonElement("completedAt")] public DateTime? CompletedAt { get; set; }
}

public record AssignmentDto(string? Title, string? Class, string? Due, string? DueTime,
    string? Description, List<Subtask>? Subtasks, string? Reminder, int? EstimatedMinutes = null, int? Importance = null);
