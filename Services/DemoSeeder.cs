using ScholarArena.Models;

namespace ScholarArena.Services;

/// <summary>
/// Creates the live-demo student: level 50 with enough coins to buy every companion in the
/// shop, a believable coin history, and an empty calendar so schedule/syllabus uploads show up
/// fresh. Run it once before the demo:
///
///     ALLOW_DEMO_SEED=1 dotnet run -- --seed-demo        (PowerShell: $env:ALLOW_DEMO_SEED=1)
///
/// It only ever touches the demo account (<see cref="Email"/>), refuses to run without
/// ALLOW_DEMO_SEED=1, and should never be pointed at a production database.
/// The password is a throwaway demo value; override it with the DEMO_PASSWORD environment variable.
/// </summary>
public static class DemoSeeder
{
    public const string Email = "demo@scholararena.test";
    public const string Name = "Demo Student";
    public const string DefaultPassword = "Demo-Arena-2027";

    public const long Xp = 63_700;     // exactly level 50 (see GameStore.XpToAdvance)
    public const long Coins = 6_000;   // the whole catalog costs 5,600, so everything is affordable

    private sealed record Row(int DaysAgo, string Type, string RefId, string Label, long Xp, long Coins);

    private static readonly Row[] Activity =
    {
        new(13, "assignment", "demo-a1", "Completed an assignment", 50, 25),
        new(12, "study", "demo-s1", "20 focused study minutes", 20, 10),
        new(11, "quiz", "demo-q1", "Finished a quiz", 25, 15),
        new(10, "assignment", "demo-a2", "Completed an assignment", 50, 25),
        new(9, "flashcards", "demo-f1", "Reviewed flashcards", 15, 5),
        new(8, "study", "demo-s2", "20 focused study minutes", 20, 10),
        new(7, "assignment", "demo-a3", "Completed an assignment", 50, 25),
        new(6, "quiz", "demo-q2", "Finished a quiz", 25, 15),
        new(5, "weekly", "demo-w1", "Met weekly study goal", 100, 50),
        new(4, "study", "demo-s3", "20 focused study minutes", 20, 10),
        new(3, "assignment", "demo-a4", "Completed an assignment", 50, 25),
        new(2, "flashcards", "demo-f2", "Reviewed flashcards", 15, 5),
        new(1, "quiz", "demo-q3", "Finished a quiz", 25, 15),
        new(0, "assignment", "demo-a5", "Completed an assignment", 50, 25),
    };

    /// <summary>
    /// Builds the demo profile and its ledger. Pure (no database, no clock), so it can be tested.
    /// The ledger adds up to exactly the profile's XP and coins: recent activity plus one
    /// "starting balance" row for the rest.
    /// </summary>
    public static (Profile Profile, List<LedgerEntry> Ledger) Build(DateTime utcNow)
    {
        var ledger = Activity.Select(r =>
        {
            var at = utcNow.Date.AddDays(-r.DaysAgo).AddHours(15);
            return new LedgerEntry
            {
                Email = Email, Kind = "reward", Type = r.Type, RefId = r.RefId, Label = r.Label,
                Xp = r.Xp, Coins = r.Coins, Day = at.ToString("yyyy-MM-dd"), At = at,
            };
        }).ToList();

        ledger.Insert(0, new LedgerEntry
        {
            Email = Email, Kind = "reward", Type = "demo-grant", RefId = "starting-balance",
            Label = "Demo starting balance",
            Xp = Xp - ledger.Sum(l => l.Xp), Coins = Coins - ledger.Sum(l => l.Coins),
            Day = utcNow.Date.AddDays(-14).ToString("yyyy-MM-dd"), At = utcNow.Date.AddDays(-14),
        });

        var profile = new Profile
        {
            Email = Email, Xp = Xp, Coins = Coins, Level = GameStore.Progress(Xp).Level,
            Owned = new List<string> { GameStore.Starter }, Equipped = GameStore.Starter, StarterGranted = true,
            CreatedAt = utcNow.AddDays(-14), UpdatedAt = utcNow,
        };
        return (profile, ledger);
    }

    /// <summary>Creates the account (if needed) and resets its game state. Returns a process exit code.</summary>
    public static async Task<int> RunAsync(IServiceProvider services, CancellationToken ct = default)
    {
        if (Environment.GetEnvironmentVariable("ALLOW_DEMO_SEED") != "1")
        {
            Console.Error.WriteLine("Refusing to seed: set ALLOW_DEMO_SEED=1 to confirm this is NOT a production database.");
            return 2;
        }
        var users = (UserStore)services.GetService(typeof(UserStore))!;
        var game = (GameStore)services.GetService(typeof(GameStore))!;
        if (!game.Enabled || !await users.PingAsync(ct))
        {
            Console.Error.WriteLine("MongoDB isn't reachable. Start it (or set MONGODB_URI) and try again.");
            return 1;
        }

        var password = Environment.GetEnvironmentVariable("DEMO_PASSWORD");
        if (string.IsNullOrWhiteSpace(password)) password = DefaultPassword;

        string recovery = "(existing account - recovery code unchanged)";
        if (await users.FindByEmailAsync(Email, ct) is null)
        {
            var created = await users.CreateWithRecoveryAsync(Name, Email, password, ct);
            recovery = created.Code;
        }

        var (profile, ledger) = Build(DateTime.UtcNow);
        await game.SeedAsync(profile, ledger, ct);

        Console.WriteLine("Demo account ready.");
        Console.WriteLine($"  Email:         {Email}");
        Console.WriteLine($"  Password:      {(recovery.StartsWith("(") ? "(unchanged)" : password)}");
        Console.WriteLine($"  Recovery code: {recovery}");
        Console.WriteLine($"  Level {profile.Level}, {profile.Coins:N0} coins, {profile.Xp:N0} XP. Shop: every companion is affordable.");
        return 0;
    }
}
