using MongoDB.Driver;
using ScholarArena.Models;

namespace ScholarArena.Services;

// Per-student classes in MongoDB. Notes, resources, and grades are embedded in
// the class document; a full update (PUT) replaces the editable fields so the
// client can manage those lists simply.
public sealed class ClassStore
{
    private readonly IMongoCollection<ClassItem> _col;
    public bool Enabled { get; }

    public ClassStore(IConfiguration config, ILogger<ClassStore> log)
    {
        var uri = config["MONGODB_URI"];
        if (string.IsNullOrWhiteSpace(uri)) uri = "mongodb://localhost:27017";
        var dbName = config["MONGODB_DB"];
        if (string.IsNullOrWhiteSpace(dbName)) dbName = "scholararena";
        try
        {
            var settings = MongoClientSettings.FromConnectionString(uri);
            settings.ServerSelectionTimeout = TimeSpan.FromSeconds(5);
            _col = new MongoClient(settings).GetDatabase(dbName).GetCollection<ClassItem>("classes");
            _col.Indexes.CreateOne(new CreateIndexModel<ClassItem>(Builders<ClassItem>.IndexKeys.Ascending(c => c.Email)));
            Enabled = true;
        }
        catch (Exception e) { Enabled = false; _col = null!; log.LogWarning(e, "ClassStore init failed."); }
    }

    /// <summary>All of a student's classes, sorted by name.</summary>
    public async Task<List<ClassItem>> ListAsync(string email, CancellationToken ct = default)
    {
        email = UserStore.Normalize(email);
        return await _col.Find(c => c.Email == email).SortBy(c => c.Name).ToListAsync(ct);
    }

    /// <summary>One class by id, scoped to its owner (null if not theirs / missing).</summary>
    public Task<ClassItem?> GetAsync(string email, string id, CancellationToken ct = default) =>
        _col.Find(c => c.Email == UserStore.Normalize(email) && c.Id == id).FirstOrDefaultAsync(ct)!;

    /// <summary>Creates a class from the DTO (meeting info only; notes/resources/grades start empty and are added via Update).</summary>
    public async Task<ClassItem> CreateAsync(string email, ClassDto d, CancellationToken ct = default)
    {
        var c = new ClassItem
        {
            Email = UserStore.Normalize(email),
            Name = (d.Name ?? "").Trim(), Code = (d.Code ?? "").Trim(),
            Color = string.IsNullOrWhiteSpace(d.Color) ? "#2F7DC4" : d.Color!.Trim(),
            Instructor = (d.Instructor ?? "").Trim(), Location = (d.Location ?? "").Trim(),
            Days = d.Days ?? new(), Start = Blank(d.Start), End = Blank(d.End),
        };
        await _col.InsertOneAsync(c, cancellationToken: ct);
        return c;
    }

    /// <summary>
    /// Full update: replaces the editable fields AND the whole notes/resources/grades
    /// lists with what the client sent. The client always posts the complete lists, so
    /// there's no separate "add one note" endpoint — simpler, if a bit chattier.
    /// </summary>
    public async Task<ClassItem?> UpdateAsync(string email, string id, ClassDto d, CancellationToken ct = default)
    {
        email = UserStore.Normalize(email);
        var u = Builders<ClassItem>.Update
            .Set(c => c.Name, (d.Name ?? "").Trim())
            .Set(c => c.Code, (d.Code ?? "").Trim())
            .Set(c => c.Color, string.IsNullOrWhiteSpace(d.Color) ? "#2F7DC4" : d.Color!.Trim())
            .Set(c => c.Instructor, (d.Instructor ?? "").Trim())
            .Set(c => c.Location, (d.Location ?? "").Trim())
            .Set(c => c.Days, d.Days ?? new())
            .Set(c => c.Start, Blank(d.Start)).Set(c => c.End, Blank(d.End))
            .Set(c => c.Archived, d.Archived ?? false)
            .Set(c => c.Notes, CleanNotes(d.Notes))
            .Set(c => c.Resources, CleanRes(d.Resources))
            .Set(c => c.Grades, CleanGrades(d.Grades));
        return await _col.FindOneAndUpdateAsync<ClassItem>(c => c.Email == email && c.Id == id, u,
            new FindOneAndUpdateOptions<ClassItem> { ReturnDocument = ReturnDocument.After }, ct);
    }

    /// <summary>Deletes a class. Returns true if a row was actually removed.</summary>
    public async Task<bool> DeleteAsync(string email, string id, CancellationToken ct = default)
    {
        email = UserStore.Normalize(email);
        var r = await _col.DeleteOneAsync(c => c.Email == email && c.Id == id, ct);
        return r.DeletedCount > 0;
    }

    // The Clean* helpers sanitize each embedded list before we save: trim text,
    // drop empty rows, give every item a stable id, and backfill sane defaults
    // (e.g. a grade's Max defaults to 100, Weight to 1) so later math never divides by zero.
    private static string? Blank(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();
    private static List<Note> CleanNotes(List<Note>? n) => (n ?? new())
        .Select(x => new Note { Id = Id(x.Id), Title = (x.Title ?? "").Trim(), Body = x.Body ?? "", UpdatedAt = DateTime.UtcNow }).ToList();
    private static List<Resource> CleanRes(List<Resource>? r) => (r ?? new())
        .Where(x => !string.IsNullOrWhiteSpace(x.Url) || !string.IsNullOrWhiteSpace(x.Title))
        .Select(x => new Resource { Id = Id(x.Id), Type = string.IsNullOrEmpty(x.Type) ? "link" : x.Type, Title = (x.Title ?? "").Trim(), Url = (x.Url ?? "").Trim() }).ToList();
    private static List<GradeItem> CleanGrades(List<GradeItem>? g) => (g ?? new())
        .Where(x => !string.IsNullOrWhiteSpace(x.Name))
        .Select(x => new GradeItem { Id = Id(x.Id), Name = x.Name.Trim(), Category = (x.Category ?? "").Trim(), Score = x.Score, Max = x.Max <= 0 ? 100 : x.Max, Weight = x.Weight <= 0 ? 1 : x.Weight }).ToList();
    private static string Id(string? s) => string.IsNullOrEmpty(s) ? Guid.NewGuid().ToString("N") : s;
}
