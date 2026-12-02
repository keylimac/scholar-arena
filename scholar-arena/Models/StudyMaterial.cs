using MongoDB.Bson.Serialization.Attributes;

namespace ScholarArena.Models;

// a file a student uploaded for a class. the bytes are in GridFS (see MaterialStore)
[BsonIgnoreExtraElements]
public class StudyMaterial
{
    [BsonId]
    [BsonRepresentation(MongoDB.Bson.BsonType.ObjectId)]
    public string? Id { get; set; }

    [BsonElement("email")] public string Email { get; set; } = "";
    [BsonElement("classId")] public string ClassId { get; set; } = "";
    [BsonElement("className")] public string ClassName { get; set; } = "";
    [BsonElement("fileName")] public string FileName { get; set; } = "";
    [BsonElement("contentType")] public string ContentType { get; set; } = "";
    [BsonElement("sizeBytes")] public long SizeBytes { get; set; }
    [BsonElement("gridFsId")] public string GridFsId { get; set; } = "";
    [BsonElement("createdAt")] public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
