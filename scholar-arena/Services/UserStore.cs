using System.Security.Cryptography;
using System.Text;
using MongoDB.Driver;
using ScholarArena.Models;

namespace ScholarArena.Services;

// MongoDB-backed account store for student logins, plus PBKDF2 password
// hashing. The connection string + database name come from configuration
// (MONGODB_URI / MONGODB_DB, env-first) so the DB can be hosted anywhere —
// a teammate supplies the real URI; it defaults to a local mongod for dev.
public sealed class UserStore
{
    private readonly IMongoCollection<User> _users;
    public bool Enabled { get; }

    public UserStore(IConfiguration config, ILogger<UserStore> log)
    {
        var uri = config["MONGODB_URI"];
        if (string.IsNullOrWhiteSpace(uri)) uri = "mongodb://localhost:27017";
        var dbName = config["MONGODB_DB"];
        if (string.IsNullOrWhiteSpace(dbName)) dbName = "scholararena";

        try
        {
            var settings = MongoClientSettings.FromConnectionString(uri);
            // Fail fast instead of hanging the request if the DB is unreachable.
            settings.ServerSelectionTimeout = TimeSpan.FromSeconds(5);
            var client = new MongoClient(settings);
            _users = client.GetDatabase(dbName).GetCollection<User>("users");

            // One account per email (case-insensitive — we store lowercase).
            var keys = Builders<User>.IndexKeys.Ascending(u => u.Email);
            _users.Indexes.CreateOne(new CreateIndexModel<User>(keys, new CreateIndexOptions { Unique = true }));
            Enabled = true;
            log.LogInformation("UserStore connected to MongoDB database '{Db}'.", dbName);
        }
        catch (Exception e)
        {
            Enabled = false;
            log.LogWarning(e, "UserStore could not initialize MongoDB — auth endpoints will report unavailable.");
            _users = null!;
        }
    }

    /// <summary>Lightweight connectivity check for the /api/health endpoint. True if MongoDB answers a ping.</summary>
    public async Task<bool> PingAsync(CancellationToken ct = default)
    {
        if (!Enabled) return false;
        try
        {
            await _users.Database.RunCommandAsync<MongoDB.Bson.BsonDocument>(
                new MongoDB.Bson.BsonDocument("ping", 1), cancellationToken: ct);
            return true;
        }
        catch { return false; }
    }

    /// <summary>
    /// Canonical email form: trimmed + lowercased. EVERY store calls this before a
    /// query so "Sam@X.com" and "sam@x.com" are the same account — emails are both the
    /// login and the primary key across users/profiles/assignments/classes/events.
    /// </summary>
    public static string Normalize(string email) => (email ?? "").Trim().ToLowerInvariant();

    /// <summary>Finds an account by email (normalized first), or null if there's no match.</summary>
    public Task<User?> FindByEmailAsync(string email, CancellationToken ct = default) =>
        _users.Find(u => u.Email == Normalize(email)).FirstOrDefaultAsync(ct)!;

    /// <summary>Creates a new account, storing only the PBKDF2 hash of the password — never the password itself.</summary>
    public async Task<User> CreateAsync(string name, string email, string password, CancellationToken ct = default)
    {
        var user = new User
        {
            Name = name.Trim(),
            Email = Normalize(email),
            PasswordHash = HashPassword(password),
            AuthVersion = Guid.NewGuid().ToString("N"),
            CreatedAt = DateTime.UtcNow,
        };
        await _users.InsertOneAsync(user, cancellationToken: ct);
        return user;
    }

    // Letters and digits that are easy to read (no 0/O, 1/I/L, U)
    private const string CodeChars = "ABCDEFGHJKMNPQRSTVWXYZ23456789";

    /// <summary>Makes a code like K7QM-2XTP-W9NA-4RDE.</summary>
    public static string NewRecoveryCode()
    {
        var chars = new char[16];
        for (int i = 0; i < chars.Length; i++)
            chars[i] = CodeChars[RandomNumberGenerator.GetInt32(CodeChars.Length)];
        var s = new string(chars);
        return $"{s[..4]}-{s[4..8]}-{s[8..12]}-{s[12..]}";
    }

    // Ignore case, dashes and spaces when comparing codes
    public static string NormalizeCode(string? code) =>
        new string((code ?? "").Where(char.IsLetterOrDigit).ToArray()).ToUpperInvariant();

    public static string HashRecovery(string code) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(NormalizeCode(code))));

    public static bool CodeMatches(User user, string? code)
    {
        if (string.IsNullOrEmpty(user.RecoveryHash)) return false;
        var clean = NormalizeCode(code);
        if (clean.Length != 16) return false;
        var typed = Encoding.UTF8.GetBytes(HashRecovery(clean));
        var stored = Encoding.UTF8.GetBytes(user.RecoveryHash);
        return typed.Length == stored.Length && CryptographicOperations.FixedTimeEquals(typed, stored);
    }

    /// <summary>Creates an account and its first recovery code. The code is only returned here, never stored.</summary>
    public async Task<(User User, string Code)> CreateWithRecoveryAsync(string name, string email, string password, CancellationToken ct = default)
    {
        var code = NewRecoveryCode();
        var user = new User
        {
            Name = name.Trim(),
            Email = Normalize(email),
            PasswordHash = HashPassword(password),
            AuthVersion = Guid.NewGuid().ToString("N"),
            RecoveryHash = HashRecovery(code),
            CreatedAt = DateTime.UtcNow,
        };
        await _users.InsertOneAsync(user, cancellationToken: ct);
        return (user, code);
    }

    /// <summary>Gives an account a new recovery code (used for accounts made before codes existed).</summary>
    public async Task<string> RotateRecoveryAsync(string email, CancellationToken ct = default)
    {
        var code = NewRecoveryCode();
        await _users.UpdateOneAsync(u => u.Email == Normalize(email),
            Builders<User>.Update.Set(u => u.RecoveryHash, HashRecovery(code)), cancellationToken: ct);
        return code;
    }

    /// <summary>Saves a reset token that lasts 15 minutes. Called after a correct recovery code.</summary>
    public async Task<bool> IssueRecoveryTokenAsync(string email, string tokenDigest, CancellationToken ct = default)
    {
        var result = await _users.UpdateOneAsync(u => u.Email == Normalize(email),
            Builders<User>.Update.Set(u => u.ResetHash, tokenDigest)
                .Set(u => u.ResetExpiresAt, DateTime.UtcNow.AddMinutes(15)), cancellationToken: ct);
        return result.ModifiedCount == 1;
    }

    /// <summary>
    /// Uses up a reset token, sets the new password and makes a new recovery code.
    /// Returns the new code, or null if the token is wrong or expired.
    /// </summary>
    public async Task<string?> ResetPasswordAsync(string tokenHash, string newPassword, CancellationToken ct = default)
    {
        var code = NewRecoveryCode();
        var filter = Builders<User>.Filter.Eq(u => u.ResetHash, tokenHash) &
                     Builders<User>.Filter.Gt(u => u.ResetExpiresAt, DateTime.UtcNow);
        var update = Builders<User>.Update.Set(u => u.PasswordHash, HashPassword(newPassword))
            .Set(u => u.AuthVersion, Guid.NewGuid().ToString("N"))
            .Set(u => u.RecoveryHash, HashRecovery(code))
            .Unset(u => u.ResetHash).Unset(u => u.ResetExpiresAt).Unset(u => u.ResetRequestedAt);
        var result = await _users.UpdateOneAsync(filter, update, cancellationToken: ct);
        return result.ModifiedCount == 1 ? code : null;
    }

    /// <summary>Stores only a SHA-256 digest of an emailed reset token. Cooldown prevents repeated messages.</summary>
    public async Task<bool> SetResetTokenAsync(string email, string hash, DateTime now, CancellationToken ct = default)
    {
        var filter = Builders<User>.Filter.Eq(u => u.Email, Normalize(email)) &
                     (Builders<User>.Filter.Eq(u => u.ResetRequestedAt, null) |
                      Builders<User>.Filter.Lt(u => u.ResetRequestedAt, now.AddMinutes(-2)));
        var update = Builders<User>.Update.Set(u => u.ResetHash, hash)
            .Set(u => u.ResetExpiresAt, now.AddMinutes(30))
            .Set(u => u.ResetRequestedAt, now);
        var r = await _users.UpdateOneAsync(filter, update, cancellationToken: ct);
        return r.ModifiedCount == 1;
    }

    /// <summary>Atomic single-use token consumption; changing the password rotates the cookie version.</summary>
    public async Task<bool> ConsumeResetTokenAsync(string tokenHash, string newPassword, CancellationToken ct = default)
    {
        var filter = Builders<User>.Filter.Eq(u => u.ResetHash, tokenHash) &
                     Builders<User>.Filter.Gt(u => u.ResetExpiresAt, DateTime.UtcNow);
        var update = Builders<User>.Update.Set(u => u.PasswordHash, HashPassword(newPassword))
            .Set(u => u.AuthVersion, Guid.NewGuid().ToString("N"))
            .Unset(u => u.ResetHash).Unset(u => u.ResetExpiresAt).Unset(u => u.ResetRequestedAt);
        var r = await _users.UpdateOneAsync(filter, update, cancellationToken: ct);
        return r.ModifiedCount == 1;
    }

    // ── PBKDF2 (SHA-256, 600k iterations). Format: v1.iterations.salt.hash ──
    // We store a self-describing string so verification needs no extra columns: the
    // "v1" tag lets us change the scheme later, and the iteration count + salt travel
    // with the hash. A random per-user salt means identical passwords hash differently.
    private const int Iterations = 600_000;
    private const int SaltSize = 16;
    private const int HashSize = 32;

    /// <summary>Hashes a password with a fresh random salt. Returns the "v1.iters.salt.hash" string to store.</summary>
    public static string HashPassword(string password)
    {
        var salt = RandomNumberGenerator.GetBytes(SaltSize);
        var hash = Rfc2898DeriveBytes.Pbkdf2(password, salt, Iterations, HashAlgorithmName.SHA256, HashSize);
        return $"v1.{Iterations}.{Convert.ToBase64String(salt)}.{Convert.ToBase64String(hash)}";
    }

    /// <summary>
    /// Checks a password against a stored "v1.iters.salt.hash" string. Re-derives the
    /// hash with the salt/iterations pulled from the string and compares. Uses a
    /// constant-time compare so timing can't leak how much of the hash matched.
    /// </summary>
    public static bool VerifyPassword(string password, string stored)
    {
        var parts = (stored ?? "").Split('.');
        if (parts.Length != 4 || parts[0] != "v1") return false;
        if (!int.TryParse(parts[1], out var iters) || iters < 10_000 || iters > 1_000_000) return false;
        byte[] salt, expected;
        try { salt = Convert.FromBase64String(parts[2]); expected = Convert.FromBase64String(parts[3]); }
        catch { return false; }
        var actual = Rfc2898DeriveBytes.Pbkdf2(password, salt, iters, HashAlgorithmName.SHA256, expected.Length);
        return CryptographicOperations.FixedTimeEquals(actual, expected);
    }
}
