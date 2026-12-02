using MongoDB.Bson;
using MongoDB.Bson.Serialization.Attributes;

namespace ScholarArena.Models;

// A student account, as stored in MongoDB. The password is NEVER stored in
// plaintext — only a PBKDF2 hash (see Services/UserStore).
public class User
{
    [BsonId]
    [BsonRepresentation(BsonType.ObjectId)]
    public string? Id { get; set; }

    [BsonElement("name")]
    public string Name { get; set; } = "";

    // Stored lowercased; a unique index enforces one account per email.
    [BsonElement("email")]
    public string Email { get; set; } = "";

    [BsonElement("passwordHash")]
    public string PasswordHash { get; set; } = "";

    // A password reset invalidates every existing login cookie.
    [BsonElement("authVersion")]
    public string AuthVersion { get; set; } = ""; // legacy accounts; populated on new signup/reset

    // Hash of the one-time recovery code
    [BsonElement("recoveryHash")]
    public string? RecoveryHash { get; set; }

    [BsonElement("resetHash")]
    public string? ResetHash { get; set; }

    [BsonElement("resetExpiresAt")]
    public DateTime? ResetExpiresAt { get; set; }

    [BsonElement("resetRequestedAt")]
    public DateTime? ResetRequestedAt { get; set; }

    [BsonElement("createdAt")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
