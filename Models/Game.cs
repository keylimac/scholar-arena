using MongoDB.Bson.Serialization.Attributes;

namespace ScholarArena.Models;

// The two MongoDB documents behind the economy: Profile (the student's current
// totals) and LedgerEntry (the immutable log of how they got there). GameStore
// reads/writes both; the ledger is the source of truth, the profile is the fast
// cached summary. [BsonElement] names set how each field is stored in Mongo.

// A student's game profile — the account-level economy state. Keyed by email
// (the account id). XP/coins/level/ownership are server-authoritative.
public class Profile
{
    [BsonId]
    public string Email { get; set; } = "";   // lowercased account email

    [BsonElement("xp")]      public long Xp { get; set; }        // cumulative total XP
    [BsonElement("coins")]   public long Coins { get; set; }
    [BsonElement("level")]   public int Level { get; set; } = 1;
    [BsonElement("equipped")] public string Equipped { get; set; } = "";  // the active companion's id
    [BsonElement("owned")]   public List<string> Owned { get; set; } = new();  // character ids the student has unlocked
    [BsonElement("starterGranted")] public bool StarterGranted { get; set; }  // guards against re-granting the free starter
    [BsonElement("createdAt")] public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    [BsonElement("updatedAt")] public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

// One row in the rewards/purchases ledger. A unique index on (email,type,refId)
// makes every reward and purchase idempotent — double-clicks and retries cannot
// duplicate them. Also powers Coin History and Scholar Progress.
public class LedgerEntry
{
    [BsonId]
    [BsonRepresentation(MongoDB.Bson.BsonType.ObjectId)]
    public string? Id { get; set; }

    [BsonElement("email")] public string Email { get; set; } = "";
    [BsonElement("kind")]  public string Kind { get; set; } = "reward";  // reward | purchase | level-bonus
    [BsonElement("type")]  public string Type { get; set; } = "";        // e.g. assignment, study, quiz, purchase
    [BsonElement("refId")] public string RefId { get; set; } = "";       // assignment id, session id, character id…
    [BsonElement("label")] public string Label { get; set; } = "";
    [BsonElement("xp")]    public long Xp { get; set; }
    [BsonElement("coins")] public long Coins { get; set; }               // +earned / -spent
    [BsonElement("day")]   public string Day { get; set; } = "";         // yyyy-MM-dd (account tz) for daily limits
    [BsonElement("at")]    public DateTime At { get; set; } = DateTime.UtcNow;
}
