using MongoDB.Driver;
using ScholarArena.Models;

namespace ScholarArena.Services;

// Per-student assignments in MongoDB. Completion rewards are handled by the
// endpoint via GameStore (idempotent on the assignment id), so re-completing a
// reopened assignment never pays twice.
public sealed class AssignmentStore
{
    private readonly IMongoCollection<Assignment> _col;
    public bool Enabled { get; }

    public AssignmentStore(IConfiguration config, ILogger<AssignmentStore> log)
    {
        var uri = config["MONGODB_URI"];
        if (string.IsNullOrWhiteSpace(uri)) uri = "mongodb://localhost:27017";
        var dbName = config["MONGODB_DB"];
        if (string.IsNullOrWhiteSpace(dbName)) dbName = "scholararena";
        try
        {
            var settings = MongoClientSettings.FromConnectionString(uri);
            settings.ServerSelectionTimeout = TimeSpan.FromSeconds(5);
            _col = new MongoClient(settings).GetDatabase(dbName).GetCollection<Assignment>("assignments");
            _col.Indexes.CreateOne(new CreateIndexModel<Assignment>(
                Builders<Assignment>.IndexKeys.Ascending(a => a.Email).Ascending(a => a.Status)));
            Enabled = true;
        }
        catch (Exception e) { Enabled = false; _col = null!; log.LogWarning(e, "AssignmentStore init failed."); }
    }

    /// <summary>All of a student's assignments, soonest due first (undated ones sort first).</summary>
    public async Task<List<Assignment>> ListAsync(string email, CancellationToken ct = default)
    {
        email = UserStore.Normalize(email);
        return await _col.Find(a => a.Email == email)
            .SortBy(a => a.Due).ThenBy(a => a.DueTime).ToListAsync(ct);
    }

    /// <summary>One assignment by id, scoped to its owner (null if it isn't theirs / doesn't exist).</summary>
    public Task<Assignment?> GetAsync(string email, string id, CancellationToken ct = default) =>
        _col.Find(a => a.Email == UserStore.Normalize(email) && a.Id == id).FirstOrDefaultAsync(ct)!;

    /// <summary>Creates a new "active" assignment from the client's DTO, trimming/cleaning the fields.</summary>
    public async Task<Assignment> CreateAsync(string email, AssignmentDto d, CancellationToken ct = default)
    {
        var a = new Assignment
        {
            Email = UserStore.Normalize(email),
            Title = (d.Title ?? "").Trim(),
            Class = (d.Class ?? "").Trim(),
            Due = Blank(d.Due), DueTime = Blank(d.DueTime),
            Description = (d.Description ?? "").Trim(), EstimatedMinutes = Math.Clamp(d.EstimatedMinutes ?? 60, 30, 1200),
            Subtasks = CleanSubtasks(d.Subtasks),
            Reminder = string.IsNullOrWhiteSpace(d.Reminder) ? "none" : d.Reminder!.Trim(),
            Status = "active",
        };
        await _col.InsertOneAsync(a, cancellationToken: ct);
        return a;
    }

    /// <summary>Overwrites an assignment's editable fields; returns the updated doc, or null if not found. Does NOT touch status/reward.</summary>
    public async Task<Assignment?> UpdateAsync(string email, string id, AssignmentDto d, CancellationToken ct = default)
    {
        email = UserStore.Normalize(email);
        var upd = Builders<Assignment>.Update
            .Set(a => a.Title, (d.Title ?? "").Trim())
            .Set(a => a.Class, (d.Class ?? "").Trim())
            .Set(a => a.Due, Blank(d.Due))
            .Set(a => a.DueTime, Blank(d.DueTime))
            .Set(a => a.Description, (d.Description ?? "").Trim())
            .Set(a => a.EstimatedMinutes, Math.Clamp(d.EstimatedMinutes ?? 60, 30, 1200))
            .Set(a => a.Subtasks, CleanSubtasks(d.Subtasks))
            .Set(a => a.Reminder, string.IsNullOrWhiteSpace(d.Reminder) ? "none" : d.Reminder!.Trim());
        return await _col.FindOneAndUpdateAsync<Assignment>(
            a => a.Email == email && a.Id == id, upd,
            new FindOneAndUpdateOptions<Assignment> { ReturnDocument = ReturnDocument.After }, ct);
    }

    /// <summary>Deletes an assignment. Returns true if a row was actually removed.</summary>
    public async Task<bool> DeleteAsync(string email, string id, CancellationToken ct = default)
    {
        email = UserStore.Normalize(email);
        var r = await _col.DeleteOneAsync(a => a.Email == email && a.Id == id, ct);
        return r.DeletedCount > 0;
    }

    /// <summary>
    /// Flips completed/active and stamps CompletedAt. The /complete endpoint calls
    /// this then awards via GameStore — the reward (not this method) is what's
    /// idempotent, so toggling status back and forth never re-pays.
    /// </summary>
    public async Task<Assignment?> SetStatusAsync(string email, string id, bool complete, CancellationToken ct = default)
    {
        email = UserStore.Normalize(email);
        var upd = Builders<Assignment>.Update
            .Set(a => a.Status, complete ? "completed" : "active")
            .Set(a => a.CompletedAt, complete ? DateTime.UtcNow : (DateTime?)null);
        return await _col.FindOneAndUpdateAsync<Assignment>(
            a => a.Email == email && a.Id == id, upd,
            new FindOneAndUpdateOptions<Assignment> { ReturnDocument = ReturnDocument.After }, ct);
    }

    /// <summary>Copies an assignment into a fresh "(copy)" one (new id, subtasks reset to not-done, active status).</summary>
    public async Task<Assignment?> DuplicateAsync(string email, string id, CancellationToken ct = default)
    {
        var src = await GetAsync(email, id, ct);
        if (src is null) return null;
        var copy = new Assignment
        {
            Email = src.Email, Title = src.Title + " (copy)", Class = src.Class,
            Due = src.Due, DueTime = src.DueTime, Description = src.Description, EstimatedMinutes = src.EstimatedMinutes,
            Subtasks = src.Subtasks.Select(s => new Subtask { Text = s.Text, Done = false }).ToList(),
            Reminder = src.Reminder, Status = "active",
        };
        await _col.InsertOneAsync(copy, cancellationToken: ct);
        return copy;
    }

    // Empty/whitespace → null (so we store a real absent value, not "").
    private static string? Blank(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();
    // Drops blank subtasks and makes sure every one has a stable id.
    private static List<Subtask> CleanSubtasks(List<Subtask>? subs) =>
        (subs ?? new()).Where(s => !string.IsNullOrWhiteSpace(s.Text))
            .Select(s => new Subtask { Id = string.IsNullOrEmpty(s.Id) ? Guid.NewGuid().ToString("N") : s.Id, Text = s.Text.Trim(), Done = s.Done })
            .ToList();
}
