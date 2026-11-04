using MongoDB.Bson.Serialization.Attributes;

namespace ScholarArena.Models;

// The class data model. A ClassItem is one course a student is taking; its notes,
// resources, and grade items are embedded lists (not separate collections), so a
// class loads in a single document. ClassStore handles persistence; ClassDto is the
// shape the browser sends. Each embedded item carries its own id for client editing.

// A free-form note attached to a class. UpdatedAt is bumped on every save.
public class Note
{
    [BsonElement("id")] public string Id { get; set; } = Guid.NewGuid().ToString("N");
    [BsonElement("title")] public string Title { get; set; } = "";
    [BsonElement("body")] public string Body { get; set; } = "";
    [BsonElement("updatedAt")] public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

public class Resource
{
    [BsonElement("id")] public string Id { get; set; } = Guid.NewGuid().ToString("N");
    [BsonElement("type")] public string Type { get; set; } = "link"; // link (files later)
    [BsonElement("title")] public string Title { get; set; } = "";
    [BsonElement("url")] public string Url { get; set; } = "";
}

// One graded item (an exam, a homework, etc.). Score/Max give the raw grade;
// Weight is how much it counts toward the final grade. Max defaults to 100 and
// Weight to 1 so grade math never divides by zero (enforced in ClassStore).
public class GradeItem
{
    [BsonElement("id")] public string Id { get; set; } = Guid.NewGuid().ToString("N");
    [BsonElement("name")] public string Name { get; set; } = "";
    [BsonElement("category")] public string Category { get; set; } = "";
    [BsonElement("score")] public double Score { get; set; }
    [BsonElement("max")] public double Max { get; set; } = 100;
    [BsonElement("weight")] public double Weight { get; set; } = 1;
}

// A course the student is taking, with its notes/resources/grades embedded inline.
public class ClassItem
{
    [BsonId]
    [BsonRepresentation(MongoDB.Bson.BsonType.ObjectId)]
    public string? Id { get; set; }

    [BsonElement("email")] public string Email { get; set; } = "";
    [BsonElement("name")] public string Name { get; set; } = "";
    [BsonElement("code")] public string Code { get; set; } = "";
    [BsonElement("color")] public string Color { get; set; } = "#2F7DC4";
    [BsonElement("instructor")] public string Instructor { get; set; } = "";
    [BsonElement("location")] public string Location { get; set; } = "";
    [BsonElement("days")] public List<string> Days { get; set; } = new();   // Mon,Tue,…
    [BsonElement("start")] public string? Start { get; set; }               // HH:mm
    [BsonElement("end")] public string? End { get; set; }
    [BsonElement("archived")] public bool Archived { get; set; }
    [BsonElement("notes")] public List<Note> Notes { get; set; } = new();
    [BsonElement("resources")] public List<Resource> Resources { get; set; } = new();
    [BsonElement("grades")] public List<GradeItem> Grades { get; set; } = new();
    [BsonElement("createdAt")] public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public record ClassDto(string? Name, string? Code, string? Color, string? Instructor, string? Location,
    List<string>? Days, string? Start, string? End, bool? Archived,
    List<Note>? Notes, List<Resource>? Resources, List<GradeItem>? Grades);
