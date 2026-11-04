using MongoDB.Driver;
using ScholarArena.Models;

namespace ScholarArena.Services;

/// <summary>One weekly availability document per account, stored in MongoDB.</summary>
public sealed class StudyAvailabilityStore
{
    private readonly IMongoCollection<StudyAvailability> _col;
    public bool Enabled { get; }

    public StudyAvailabilityStore(IConfiguration config, ILogger<StudyAvailabilityStore> log)
    {
        var uri = config["MONGODB_URI"];
        if (string.IsNullOrWhiteSpace(uri)) uri = "mongodb://localhost:27017";
        var db = config["MONGODB_DB"];
        if (string.IsNullOrWhiteSpace(db)) db = "scholararena";
        try
        {
            var settings = MongoClientSettings.FromConnectionString(uri);
            settings.ServerSelectionTimeout = TimeSpan.FromSeconds(5);
            _col = new MongoClient(settings).GetDatabase(db).GetCollection<StudyAvailability>("studyAvailability");
            Enabled = true;
        }
        catch (Exception e) { Enabled = false; _col = null!; log.LogWarning(e, "Study availability unavailable."); }
    }

    public async Task<List<StudyWindow>> GetAsync(string email, CancellationToken ct = default) =>
        (await _col.Find(a => a.Email == UserStore.Normalize(email)).FirstOrDefaultAsync(ct))?.Windows ?? new();

    public async Task SaveAsync(string email, List<StudyWindow> windows, CancellationToken ct = default)
    {
        email = UserStore.Normalize(email);
        var doc = new StudyAvailability { Email = email, Windows = windows };
        await _col.ReplaceOneAsync(a => a.Email == email, doc,
            new ReplaceOptions { IsUpsert = true }, ct);
    }
}
