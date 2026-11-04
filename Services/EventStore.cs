using MongoDB.Driver;
using ScholarArena.Models;

namespace ScholarArena.Services;

// Per-student calendar events in MongoDB. These are the custom events the student
// adds by hand (study blocks, personal reminders, etc.). Assignment due dates and
// class meetings are NOT stored here — the client overlays those from the
// assignments/classes it already has. Same shape as the other stores: a Mongo
// collection, an Enabled flag, and CRUD scoped to server-verified account email.
public sealed class EventStore
{
    private readonly IMongoCollection<CalEvent> _col;
    public bool Enabled { get; }

    public EventStore(IConfiguration config, ILogger<EventStore> log)
    {
        var uri = config["MONGODB_URI"];
        if (string.IsNullOrWhiteSpace(uri)) uri = "mongodb://localhost:27017";
        var dbName = config["MONGODB_DB"];
        if (string.IsNullOrWhiteSpace(dbName)) dbName = "scholararena";
        try
        {
            var settings = MongoClientSettings.FromConnectionString(uri);
            settings.ServerSelectionTimeout = TimeSpan.FromSeconds(5);
            _col = new MongoClient(settings).GetDatabase(dbName).GetCollection<CalEvent>("events");
            _col.Indexes.CreateOne(new CreateIndexModel<CalEvent>(Builders<CalEvent>.IndexKeys.Ascending(e => e.Email)));
            Enabled = true;
        }
        catch (Exception e) { Enabled = false; _col = null!; log.LogWarning(e, "EventStore init failed."); }
    }

    /// <summary>All of a student's custom events, sorted by date.</summary>
    public async Task<List<CalEvent>> ListAsync(string email, CancellationToken ct = default)
    {
        email = UserStore.Normalize(email);
        return await _col.Find(e => e.Email == email).SortBy(e => e.Date).ToListAsync(ct);
    }

    public Task<CalEvent?> GetAsync(string email, string id, CancellationToken ct = default) =>
        _col.Find(e => e.Email == UserStore.Normalize(email) && e.Id == id).FirstOrDefaultAsync(ct)!;

    /// <summary>Saves a planner event using the same calendar collection as manual events.</summary>
    public async Task<CalEvent> CreatePlannedAsync(string email, Assignment assignment, string date, string start, string end, CancellationToken ct = default)
    {
        var e = new CalEvent
        {
            Email = UserStore.Normalize(email), Title = "Study: " + assignment.Title,
            Type = "study", Class = assignment.Class, Date = date, Start = start, End = end,
            Repeat = "none", Source = "planner", AssignmentId = assignment.Id,
            Notes = "Suggested study session for " + assignment.Title
        };
        await _col.InsertOneAsync(e, cancellationToken: ct);
        return e;
    }

    /// <summary>Creates a new calendar event from the DTO.</summary>
    public async Task<CalEvent> CreateAsync(string email, EventDto d, CancellationToken ct = default)
    {
        var e = Map(new CalEvent { Email = UserStore.Normalize(email) }, d);
        await _col.InsertOneAsync(e, cancellationToken: ct);
        return e;
    }

    /// <summary>Overwrites an event's fields; returns the updated doc, or null if not found.</summary>
    public async Task<CalEvent?> UpdateAsync(string email, string id, EventDto d, CancellationToken ct = default)
    {
        email = UserStore.Normalize(email);
        var u = Builders<CalEvent>.Update
            .Set(e => e.Title, (d.Title ?? "").Trim()).Set(e => e.Type, Norm(d.Type, "event"))
            .Set(e => e.Class, (d.Class ?? "").Trim()).Set(e => e.Date, (d.Date ?? "").Trim())
            .Set(e => e.Start, Blank(d.Start)).Set(e => e.End, Blank(d.End))
            .Set(e => e.Repeat, Norm(d.Repeat, "none")).Set(e => e.Reminder, Norm(d.Reminder, "none"))
            .Set(e => e.Notes, (d.Notes ?? "").Trim());
        return await _col.FindOneAndUpdateAsync<CalEvent>(e => e.Email == email && e.Id == id, u,
            new FindOneAndUpdateOptions<CalEvent> { ReturnDocument = ReturnDocument.After }, ct);
    }

    /// <summary>Deletes an event. Returns true if a row was actually removed.</summary>
    public async Task<bool> DeleteAsync(string email, string id, CancellationToken ct = default)
    {
        email = UserStore.Normalize(email);
        var r = await _col.DeleteOneAsync(e => e.Email == email && e.Id == id, ct);
        return r.DeletedCount > 0;
    }

    // Copies the DTO's fields onto an event, trimming text and defaulting the enum-ish
    // fields (type/repeat/reminder). Shared by Create so new and existing events clean up identically.
    private static CalEvent Map(CalEvent e, EventDto d)
    {
        e.Title = (d.Title ?? "").Trim(); e.Type = Norm(d.Type, "event"); e.Class = (d.Class ?? "").Trim();
        e.Date = (d.Date ?? "").Trim(); e.Start = Blank(d.Start); e.End = Blank(d.End);
        e.Repeat = Norm(d.Repeat, "none"); e.Reminder = Norm(d.Reminder, "none"); e.Notes = (d.Notes ?? "").Trim();
        return e;
    }
    private static string? Blank(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();
    private static string Norm(string? s, string def) => string.IsNullOrWhiteSpace(s) ? def : s.Trim();
}
