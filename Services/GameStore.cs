using MongoDB.Driver;
using ScholarArena.Models;

namespace ScholarArena.Services;

// Server-authoritative economy: XP, coins, levels, character ownership.
// All reward values and prices live here (never trusted from the client).
// Idempotency: a unique index on the ledger's (email,type,refId) makes every
// reward and purchase happen at most once — double-clicks/retries can't dupe.
public sealed class GameStore
{
    // The companion every new student starts with, free and pre-equipped.
    public const string Starter = "bucky";

    // Server-side reward table (blueprint "STARTING REWARD TABLE"). This is the
    // ONLY place payout amounts live — the client never sends how much to award,
    // it just names the action ("study", "quiz", …) and we look it up here.
    // DailyLimit == null means "no cap" (e.g. assignments pay every time, once each).
    public readonly record struct RewardDef(long Xp, long Coins, int? DailyLimit, string Label);
    private static readonly Dictionary<string, RewardDef> Rewards = new()
    {
        ["assignment"] = new(50, 25, null, "Completed an assignment"),
        ["study"]      = new(20, 10, 3,    "20 focused study minutes"),
        ["quiz"]       = new(25, 15, 3,    "Finished a quiz"),
        ["flashcards"] = new(15, 5,  2,    "Reviewed flashcards"),
        ["quest"]      = new(15, 10, 3,    "Completed a daily quest"),
        ["weekly"]     = new(100, 50, null, "Met weekly study goal"),
    };

    // Character prices (mirrors wwwroot/assets/characters/catalog.json; starter free).
    public static readonly Dictionary<string, (string Name, long Price)> Catalog = new()
    {
        ["bucky"]=("Bucky",0), ["rigby"]=("Rigby",100), ["corsair"]=("Peppers",100),
        ["claude"]=("Claude",100), ["replay"]=("Replay",100), ["mason"]=("Mason",200),
        ["herald"]=("Herald",200), ["spore"]=("Spore",200), ["glitch"]=("Glitch",200),
        ["cipher"]=("Cipher",350), ["fallout"]=("Fallout",350), ["husk"]=("Husk",350),
        ["mordecai"]=("Mordecai",350), ["hollowjack"]=("Hollowjack",500),
        ["the_shape"]=("The Shape",500), ["voorhees"]=("Voorhees",500),
        ["golden-fox"]=("Golden Fox",100), ["summit-owl"]=("Summit Owl",200),
        ["buc-scholar"]=("Buc the Scholar",350), ["mountain-mage"]=("Mountain Mage",350),
        ["campus-knight"]=("Campus Knight",500),
    };

    private readonly IMongoCollection<Profile> _profiles;   // one doc per student (XP/coins/owned)
    private readonly IMongoCollection<LedgerEntry> _ledger;  // append-only record of every payout/purchase
    // False when MongoDB couldn't be reached at startup. Endpoints check this and
    // return 503 instead of throwing, so the app degrades gracefully without a DB.
    public bool Enabled { get; }

    // Connects to MongoDB and ensures the indexes the economy relies on. The big
    // one is the UNIQUE index on the ledger's (email,type,refId): that's what makes
    // every reward/purchase "at most once" — a duplicate insert fails at the DB.
    public GameStore(IConfiguration config, ILogger<GameStore> log)
    {
        var uri = config["MONGODB_URI"];
        if (string.IsNullOrWhiteSpace(uri)) uri = "mongodb://localhost:27017";
        var dbName = config["MONGODB_DB"];
        if (string.IsNullOrWhiteSpace(dbName)) dbName = "scholararena";
        try
        {
            var settings = MongoClientSettings.FromConnectionString(uri);
            settings.ServerSelectionTimeout = TimeSpan.FromSeconds(5);
            var db = new MongoClient(settings).GetDatabase(dbName);
            _profiles = db.GetCollection<Profile>("profiles");
            _ledger = db.GetCollection<LedgerEntry>("ledger");
            // THE idempotency guard: one (email,type,refId) can exist only once.
            var key = Builders<LedgerEntry>.IndexKeys
                .Ascending(l => l.Email).Ascending(l => l.Type).Ascending(l => l.RefId);
            _ledger.Indexes.CreateOne(new CreateIndexModel<LedgerEntry>(key, new CreateIndexOptions { Unique = true }));
            // Non-unique helper index: makes the "how many of this type today?"
            // daily-limit count fast.
            _ledger.Indexes.CreateOne(new CreateIndexModel<LedgerEntry>(
                Builders<LedgerEntry>.IndexKeys.Ascending(l => l.Email).Ascending(l => l.Type).Ascending(l => l.Day)));
            Enabled = true;
            log.LogInformation("GameStore connected.");
        }
        catch (Exception e)
        {
            Enabled = false; _profiles = null!; _ledger = null!;
            log.LogWarning(e, "GameStore could not initialize MongoDB.");
        }
    }

    // ── level math (blueprint: XP to advance from level L = 100 + 50*(L-1)) ──
    // Each level costs a bit more than the last: 100 to reach L2, 150 for L3, 200
    // for L4, and so on. Only total XP is stored; level is always recomputed from it.
    /// <summary>XP needed to go from <paramref name="level"/> to the next one. Grows linearly.</summary>
    public static long XpToAdvance(int level) => 100 + 50L * (level - 1);

    /// <summary>
    /// Turns a cumulative XP total into (current level, XP into this level, XP needed
    /// for this level). We just keep subtracting each level's cost until what's left
    /// won't cover the next one — that leftover is the progress bar inside the level.
    /// </summary>
    public static (int Level, long Into, long Need) Progress(long totalXp)
    {
        int level = 1; long consumed = 0;
        while (true)
        {
            long need = XpToAdvance(level);
            if (totalXp - consumed >= need) { consumed += need; level++; }
            else return (level, totalXp - consumed, need);
        }
    }

    // Today's date as yyyy-MM-dd (UTC) — the bucket we count against for daily limits.
    private static string Today() => DateTime.UtcNow.ToString("yyyy-MM-dd");

    /// <summary>
    /// Loads a student's profile, creating a fresh one (0 XP/coins, starter companion
    /// owned + equipped) on first access. If two first-access calls race, the loser's
    /// insert hits the duplicate-key error and we just re-read the winner's doc.
    /// </summary>
    public async Task<Profile> GetOrCreateAsync(string email, CancellationToken ct = default)
    {
        email = UserStore.Normalize(email);
        var p = await _profiles.Find(x => x.Email == email).FirstOrDefaultAsync(ct);
        if (p is not null) return p;
        p = new Profile
        {
            Email = email, Xp = 0, Coins = 0, Level = 1,
            Owned = new List<string> { Starter }, Equipped = Starter, StarterGranted = true,
        };
        try { await _profiles.InsertOneAsync(p, cancellationToken: ct); }
        catch (MongoWriteException) { p = await _profiles.Find(x => x.Email == email).FirstOrDefaultAsync(ct); }
        return p!;
    }

    // What a payout attempt produced. Awarded=false with a Reason ("duplicate",
    // "daily-limit") means nothing changed; the New* fields still reflect current state.
    public record AwardResult(bool Awarded, string Reason, long Xp, long Coins, long LevelBonus,
        long NewXp, long NewCoins, int OldLevel, int NewLevel);

    /// <summary>
    /// Grants XP + coins for one action, AT MOST ONCE. The ledger's unique index on
    /// (email,type,refId) is what guarantees "once": we write the ledger row first,
    /// and only bump the profile if that write succeeds. So the order matters —
    /// a duplicate or over-limit attempt bails out before any coins are added.
    /// </summary>
    /// <param name="type">Reward kind from the table above (assignment, study, quiz, …).</param>
    /// <param name="refId">What's being rewarded (assignment id, session id, week start…) — the dedupe key.</param>
    public async Task<AwardResult> AwardAsync(string email, string type, string refId, string? label = null, CancellationToken ct = default)
    {
        if (!Rewards.TryGetValue(type, out var def)) throw new ArgumentException($"unknown reward type '{type}'");
        email = UserStore.Normalize(email);
        var p = await GetOrCreateAsync(email, ct);

        // Fast path: have we already paid for this exact thing? If so, don't pay again.
        // (The unique index below is the real guarantee; this just saves a failed write.)
        if (await _ledger.Find(l => l.Email == email && l.Type == type && l.RefId == refId).AnyAsync(ct))
            return new(false, "duplicate", 0, 0, 0, p.Xp, p.Coins, p.Level, p.Level);

        // Daily cap: some actions (study/quiz/flashcards) can only pay a few times a
        // day. Count today's rows of this type and stop once we hit the limit.
        if (def.DailyLimit is int lim)
        {
            var today = Today();
            var count = await _ledger.CountDocumentsAsync(l => l.Email == email && l.Type == type && l.Day == today, cancellationToken: ct);
            if (count >= lim)
                return new(false, "daily-limit", 0, 0, 0, p.Xp, p.Coins, p.Level, p.Level);
        }

        // Record the payout FIRST. If a concurrent request already inserted the same
        // (email,type,refId), this throws on the unique index and we treat it as a
        // duplicate — so no coins get double-credited even under a race.
        try
        {
            await _ledger.InsertOneAsync(new LedgerEntry {
                Email = email, Kind = "reward", Type = type, RefId = refId,
                Label = label ?? def.Label, Xp = def.Xp, Coins = def.Coins, Day = Today(), At = DateTime.UtcNow,
            }, cancellationToken: ct);
        }
        catch (MongoWriteException) // lost a race — someone else recorded it
        {
            return new(false, "duplicate", 0, 0, 0, p.Xp, p.Coins, p.Level, p.Level);
        }

        // Did this XP push the student across one or more level boundaries?
        int oldLevel = Progress(p.Xp).Level;
        long newXp = p.Xp + def.Xp;
        int newLevel = Progress(newXp).Level;

        // Each new level pays a +25 coin bonus. We log one ledger row per level (refId
        // "level-N") so the bonus is idempotent too — replaying this can't re-pay a
        // level the student already reached.
        long bonus = 0;
        for (int L = oldLevel + 1; L <= newLevel; L++)
        {
            try
            {
                await _ledger.InsertOneAsync(new LedgerEntry {
                    Email = email, Kind = "level-bonus", Type = "level-bonus", RefId = $"level-{L}",
                    Label = $"Reached level {L}", Xp = 0, Coins = 25, Day = Today(), At = DateTime.UtcNow,
                }, cancellationToken: ct);
                bonus += 25;
            }
            catch (MongoWriteException) { /* bonus already granted */ }
        }

        // Now (and only now) update the cached profile totals to match the ledger.
        long newCoins = p.Coins + def.Coins + bonus;
        await _profiles.UpdateOneAsync(x => x.Email == email,
            Builders<Profile>.Update.Set(x => x.Xp, newXp).Set(x => x.Coins, newCoins)
                .Set(x => x.Level, newLevel).Set(x => x.UpdatedAt, DateTime.UtcNow), cancellationToken: ct);

        return new(true, "ok", def.Xp, def.Coins, bonus, newXp, newCoins, oldLevel, newLevel);
    }

    // Outcome of a shop purchase. Reason is "ok" | "unknown" | "owned" | "insufficient".
    public record UnlockResult(bool Ok, string Reason, long Price, long NewCoins, long Need);

    /// <summary>
    /// Buys a character for the student. Does the "charge coins + add to owned" as ONE
    /// conditional atomic update, so coins are only deducted if the same update also
    /// grants ownership — both sides succeed together or neither does. The condition
    /// (still affordable, not already owned) also blocks double-spends from a double-click.
    /// </summary>
    public async Task<UnlockResult> UnlockAsync(string email, string charId, CancellationToken ct = default)
    {
        email = UserStore.Normalize(email);
        if (!Catalog.TryGetValue(charId, out var c)) return new(false, "unknown", 0, 0, 0);
        var p = await GetOrCreateAsync(email, ct);
        if (p.Owned.Contains(charId)) return new(false, "owned", c.Price, p.Coins, 0);
        if (p.Coins < c.Price) return new(false, "insufficient", c.Price, p.Coins, c.Price - p.Coins);

        // The whole purchase in one DB operation: only matches (and only then
        // deducts + adds to Owned) if the student can still afford it AND doesn't
        // already own it. If someone else just bought it or spent the coins, the
        // filter won't match and ModifiedCount is 0 — we charged nothing.
        var filter = Builders<Profile>.Filter.Eq(x => x.Email, email)
            & Builders<Profile>.Filter.Gte(x => x.Coins, c.Price)
            & Builders<Profile>.Filter.Not(Builders<Profile>.Filter.AnyEq(x => x.Owned, charId));
        var update = Builders<Profile>.Update.Inc(x => x.Coins, -c.Price)
            .AddToSet(x => x.Owned, charId).Set(x => x.UpdatedAt, DateTime.UtcNow);
        var res = await _profiles.UpdateOneAsync(filter, update, cancellationToken: ct);
        if (res.ModifiedCount == 0)
        {
            // Nothing changed — figure out why so the UI can show the right message.
            var fresh = await GetOrCreateAsync(email, ct);
            if (fresh.Owned.Contains(charId)) return new(false, "owned", c.Price, fresh.Coins, 0);
            return new(false, "insufficient", c.Price, fresh.Coins, Math.Max(0, c.Price - fresh.Coins));
        }

        // The spend already happened above; this ledger row is just the receipt for
        // Coin History. If it somehow duplicates, we ignore it — the coins moved once.
        try
        {
            await _ledger.InsertOneAsync(new LedgerEntry {
                Email = email, Kind = "purchase", Type = "purchase", RefId = charId,
                Label = $"Unlocked {c.Name}", Xp = 0, Coins = -c.Price, Day = Today(), At = DateTime.UtcNow,
            }, cancellationToken: ct);
        }
        catch (MongoWriteException) { /* ledger already has it */ }

        return new(true, "ok", c.Price, p.Coins - c.Price, 0);
    }

    /// <summary>Sets the student's equipped companion. Returns false (no change) if they don't own it.</summary>
    public async Task<bool> EquipAsync(string email, string charId, CancellationToken ct = default)
    {
        email = UserStore.Normalize(email);
        var p = await GetOrCreateAsync(email, ct);
        if (!p.Owned.Contains(charId)) return false;
        await _profiles.UpdateOneAsync(x => x.Email == email,
            Builders<Profile>.Update.Set(x => x.Equipped, charId).Set(x => x.UpdatedAt, DateTime.UtcNow), cancellationToken: ct);
        return true;
    }

    /// <summary>
    /// Demo only (see <see cref="DemoSeeder"/>): replaces ONE student's profile and ledger with the given state.
    /// Refuses any account other than the demo account, so it can't touch real students.
    /// </summary>
    public async Task SeedAsync(Profile profile, IEnumerable<LedgerEntry> entries, CancellationToken ct = default)
    {
        if (profile.Email != DemoSeeder.Email) throw new InvalidOperationException("SeedAsync only seeds the demo account.");
        await _profiles.ReplaceOneAsync(x => x.Email == profile.Email, profile, new ReplaceOptions { IsUpsert = true }, ct);
        await _ledger.DeleteManyAsync(l => l.Email == profile.Email, ct);
        var list = entries.ToList();
        if (list.Count > 0) await _ledger.InsertManyAsync(list, cancellationToken: ct);
    }

    /// <summary>Most recent ledger rows for a student, newest first. Optional <paramref name="kind"/> filters to reward/purchase/level-bonus.</summary>
    public async Task<List<LedgerEntry>> LedgerAsync(string email, string? kind, int limit = 50, CancellationToken ct = default)
    {
        email = UserStore.Normalize(email);
        var f = Builders<LedgerEntry>.Filter.Eq(l => l.Email, email);
        if (!string.IsNullOrEmpty(kind)) f &= Builders<LedgerEntry>.Filter.Eq(l => l.Kind, kind);
        return await _ledger.Find(f).SortByDescending(l => l.At).Limit(limit).ToListAsync(ct);
    }

    // ── weekly study goal (meet it → +100 XP / +50 coins, once/week) ──
    // How many study sessions the student needs in a week to claim the weekly bonus.
    public const int WeeklyGoalSessions = 5;

    /// <summary>The Monday of the current week (UTC) as yyyy-MM-dd. Used as the week's id everywhere.</summary>
    public static string WeekStart()
    {
        var now = DateTime.UtcNow.Date;
        int diff = ((int)now.DayOfWeek + 6) % 7; // shift so Monday = 0 (C# counts Sunday = 0)
        return now.AddDays(-diff).ToString("yyyy-MM-dd");
    }

    /// <summary>Counts this student's "study" payouts across the 7 days of the current week.</summary>
    public async Task<int> StudySessionsThisWeekAsync(string email, CancellationToken ct = default)
    {
        email = UserStore.Normalize(email);
        var ws = DateTime.Parse(WeekStart());
        var days = Enumerable.Range(0, 7).Select(i => ws.AddDays(i).ToString("yyyy-MM-dd")).ToList();
        return (int)await _ledger.CountDocumentsAsync(l => l.Email == email && l.Type == "study" && days.Contains(l.Day), cancellationToken: ct);
    }

    /// <summary>Has the student already claimed the weekly bonus for the given week? (refId == weekStart.)</summary>
    public async Task<bool> HasWeeklyAsync(string email, string weekStart, CancellationToken ct = default) =>
        await _ledger.Find(l => l.Email == UserStore.Normalize(email) && l.Type == "weekly" && l.RefId == weekStart).AnyAsync(ct);
}
