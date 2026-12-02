// ── Scholar Arena — backend entry point (ASP.NET Core 9, minimal APIs) ──
// This one file wires up the whole server and declares every HTTP endpoint the
// browser calls. There's no controllers layer — each route below is just a
// lambda. The pattern is always the same: read the student's identity, check
// the store is up, do the work, return JSON.
//
// How the pieces fit:
//   • The frontend is plain JS/HTML/CSS in wwwroot/ (no framework, no build).
//   • Per-user data lives in MongoDB via the *Store services (registered below).
//   • Anything that pays out XP/coins goes through GameStore so the economy
//     stays server-authoritative — the client never decides what it earns.
//   • The AI tutor/quiz/flashcard endpoints call Anthropic via AnthropicClient.
//
// Identity: ASP.NET Core HttpOnly authentication cookies are verified against
// MongoDB on each request. All per-user stores derive identity from the cookie.
using System.Text.Json;
using System.Text;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.RateLimiting;
using ScholarArena.Models;
using ScholarArena.Services;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddHttpClient<AnthropicClient>(c =>
{
    c.Timeout = TimeSpan.FromSeconds(60);
});

// MongoDB-backed account store for student logins.
builder.Services.AddSingleton<UserStore>();
// Server-authoritative game economy (XP, coins, characters).
builder.Services.AddSingleton<GameStore>();
// Per-student assignments.
builder.Services.AddSingleton<AssignmentStore>();
// Per-student classes.
builder.Services.AddSingleton<ClassStore>();
// Per-student calendar events.
builder.Services.AddSingleton<EventStore>();
builder.Services.AddSingleton<StudyAvailabilityStore>();
builder.Services.AddHttpClient<ResetEmailSender>(client => client.Timeout = TimeSpan.FromSeconds(12));

// HttpOnly, SameSite=Strict cookies replace the forgeable X-Student header.
builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme).AddCookie(options =>
{
    options.Cookie.Name = "ScholarArena.Auth";
    options.Cookie.HttpOnly = true;
    options.Cookie.SameSite = SameSiteMode.Strict;
    options.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest; // production requires HTTPS
    options.LoginPath = "/login.html";
    options.Events.OnRedirectToLogin = ctx =>
    {
        ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
        return Task.CompletedTask;
    };
    options.Events.OnValidatePrincipal = async ctx =>
    {
        var email = ctx.Principal?.FindFirstValue(ClaimTypes.NameIdentifier);
        var version = ctx.Principal?.FindFirstValue("authVersion");
        try
        {
            var store = ctx.HttpContext.RequestServices.GetRequiredService<UserStore>();
            var user = email is null || !store.Enabled ? null : await store.FindByEmailAsync(email);
            if (user is not null && user.AuthVersion == version) return;
        }
        catch { /* fail closed if MongoDB cannot verify this cookie */ }
        ctx.RejectPrincipal();
        await ctx.HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
    };
});
builder.Services.AddAuthorization();

// Per-IP throttling plus a per-account two-minute email cooldown in UserStore.
// AUTH_RATE_LIMIT (calls per IP per 5 minutes) defaults to 10. CI raises it so the
// API tests can walk the whole recovery-code flow before proving the limit works.
var authPermitLimit = int.TryParse(builder.Configuration["AUTH_RATE_LIMIT"], out var configuredLimit) && configuredLimit > 0
    ? configuredLimit : 10;
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = 429;
    options.AddPolicy("auth", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown", _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = authPermitLimit, Window = TimeSpan.FromMinutes(5), QueueLimit = 0, AutoReplenishment = true
        }));
});

// camelCase JSON so the browser sees the same shape the React app used.
// DictionaryKeyPolicy is left unset on purpose — class-code keys like
// "CSCI 2200" and id keys like "unix" must pass through untouched.
builder.Services.ConfigureHttpJsonOptions(o =>
{
    o.SerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
    o.SerializerOptions.DefaultIgnoreCondition =
        System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull;
});

var app = builder.Build();

// One-shot demo setup: `ALLOW_DEMO_SEED=1 dotnet run -- --seed-demo` creates the level-50 demo student and exits.
if (args.Contains("--seed-demo")) { Environment.ExitCode = await DemoSeeder.RunAsync(app.Services); return; }

app.UseRouting();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
// Same-origin JS must supply a non-simple header on every authenticated mutation.
// Cross-origin HTML forms cannot send it (CORS is not enabled for this app).
app.Use(async (ctx, next) =>
{
    // Account-recovery, login and health-check endpoints are public; all other
    // APIs (including AI generation) must have a verified server cookie.
    var path = ctx.Request.Path.Value;
    var publicApi = path is "/api/health" or "/api/auth/signup" or "/api/auth/login"
        or "/api/auth/forgot-password" or "/api/auth/reset-password" or "/api/auth/recover";
    if (ctx.Request.Path.StartsWithSegments("/api") && !publicApi &&
        ctx.User.Identity?.IsAuthenticated != true)
    {
        ctx.Response.StatusCode = 401;
        await ctx.Response.WriteAsJsonAsync(new { error = "Not signed in." });
        return;
    }
    if (ctx.Request.Path.StartsWithSegments("/api") &&
        !HttpMethods.IsGet(ctx.Request.Method) && !HttpMethods.IsHead(ctx.Request.Method) &&
        !ctx.Request.Path.StartsWithSegments("/api/auth/signup") &&
        !ctx.Request.Path.StartsWithSegments("/api/auth/login") &&
        !ctx.Request.Path.StartsWithSegments("/api/auth/forgot-password") &&
        !ctx.Request.Path.StartsWithSegments("/api/auth/reset-password") &&
        !ctx.Request.Path.StartsWithSegments("/api/auth/recover") &&
        ctx.Request.Headers["X-SA-Request"] != "1")
    {
        ctx.Response.StatusCode = 403;
        await ctx.Response.WriteAsJsonAsync(new { error = "Request verification failed." });
        return;
    }
    await next(ctx);
});
app.UseDefaultFiles();
// Pages, scripts and styles must be revalidated on every load. Without this the
// browser may reuse an old login.js for hours after an update (it has no
// Cache-Control header, so the browser guesses), and new behaviour such as the
// sign-up recovery-code popup silently doesn't appear. "no-cache" still lets the
// browser keep the file; it just checks the ETag first (a cheap 304).
app.UseStaticFiles(new StaticFileOptions
{
    OnPrepareResponse = ctx =>
    {
        var ext = Path.GetExtension(ctx.File.Name);
        if (ext is ".html" or ".js" or ".css")
            ctx.Context.Response.Headers.CacheControl = "no-cache";
    }
});

// ── gen-deck: SCHOLAR writes fresh flashcards for a subject. ──
// POST /api/academics/gen-deck — called by the flashcards UI (tutor.js) when the
// student asks for an AI-generated deck. Needs ANTHROPIC_API_KEY set on the
// server. Returns { cards: [{q,a}] } or an error; nothing here touches the economy.
app.MapPost("/api/academics/gen-deck", async (GenDeckRequest body, AnthropicClient client, CancellationToken ct) =>
{
    var subject = (body.Subject ?? "").Trim();
    if (string.IsNullOrEmpty(subject))
        return Results.Json(new { error = "no subject" }, statusCode: 400);

    // Clamp the request to a sane range so one call can't ask for 10,000 cards.
    var count = Math.Max(3, Math.Min(20, body.Count ?? 8));
    // Questions the client already has, so the model doesn't repeat them.
    var avoid = body.Avoid ?? Array.Empty<string>();

    var sys = string.Join("\n",
        "You write accurate, concise study flashcards for an undergraduate student.",
        "Output ONLY a JSON array of {\"q\",\"a\"} objects — no prose, no markdown, no code fences.",
        "Questions are short and specific. Answers are correct and 1-2 sentences. Cover the real fundamentals of the subject.");

    var userLines = new List<string> { $"Generate {count} NEW flashcards for: {subject}." };
    if (avoid.Length > 0)
        userLines.Add($"Do NOT repeat these existing questions: {string.Join(" | ", avoid.Take(30))}.");
    userLines.Add($"Return ONLY the JSON array of {count} {{\"q\",\"a\"}} objects.");
    var user = string.Join("\n", userLines);

    try
    {
        var text = await client.CreateMessageAsync(2048, sys,
            new[] { new AnthropicClient.ChatMessage("user", user) }, ct);
        if (string.IsNullOrEmpty(text)) throw new InvalidOperationException("deck-gen answered empty");

        // The model is told to return bare JSON, but it sometimes adds a sentence
        // or code fence anyway. Grab the first [...] block so we can still parse it.
        var match = System.Text.RegularExpressions.Regex.Match(text, @"\[[\s\S]*\]");
        var json = match.Success ? match.Value : text;

        using var doc = JsonDocument.Parse(json);
        var cards = new List<object>();
        if (doc.RootElement.ValueKind == JsonValueKind.Array)
        {
            foreach (var el in doc.RootElement.EnumerateArray())
            {
                if (el.ValueKind != JsonValueKind.Object) continue;
                if (el.TryGetProperty("q", out var q) && q.ValueKind == JsonValueKind.String
                    && el.TryGetProperty("a", out var a) && a.ValueKind == JsonValueKind.String)
                {
                    cards.Add(new { q = q.GetString()!.Trim(), a = a.GetString()!.Trim() });
                }
            }
        }

        if (cards.Count == 0) throw new InvalidOperationException("model returned no valid cards");
        return Results.Json(new { cards });
    }
    catch (Exception e)
    {
        return Results.Json(new { error = $"deck-gen failed: {e.Message}" }, statusCode: 502);
    }
});

// ── scholar: AI tutor chat. ──
// POST /api/academics/scholar — called by the tutor chat UI (tutor.js). We give the
// model the SCHOLAR coach persona, then send the recent chat history plus the new
// message to Anthropic. Needs ANTHROPIC_API_KEY. Returns { reply, via }.
app.MapPost("/api/academics/scholar", async (ScholarRequest body, AnthropicClient client, CancellationToken ct) =>
{
    if (string.IsNullOrWhiteSpace(body.Message))
        return Results.Json(new { error = "no message" }, statusCode: 400);

    try
    {
        // Keep only the last 10 turns so the prompt stays small and cheap; older
        // history is dropped. We also ignore any role that isn't user/assistant.
        var msgs = new List<AnthropicClient.ChatMessage>();
        if (body.History is not null)
        {
            foreach (var h in body.History.TakeLast(10))
            {
                if ((h.Role == "user" || h.Role == "assistant") && h.Content is not null)
                    msgs.Add(new AnthropicClient.ChatMessage(h.Role, h.Content));
            }
        }
        msgs.Add(new AnthropicClient.ChatMessage("user", body.Message));

        var system = ScholarContext.ScholarPersona(body.Class);
        var reply = await client.CreateMessageAsync(1024, system, msgs, ct);
        if (string.IsNullOrEmpty(reply)) throw new InvalidOperationException("tutor answered empty");
        return Results.Json(new { reply, via = "api" });
    }
    catch (Exception e)
    {
        return Results.Json(new { error = $"SCHOLAR failed: {e.Message}" }, statusCode: 502);
    }
});

// ── health: is the account database reachable? ──
// GET /api/health — a quick DB ping. Handy for uptime checks / debugging a bad
// MongoDB connection. Returns 200 { db: "connected" } or 503 { db: "unavailable" }.
app.MapGet("/api/health", async (UserStore store, CancellationToken ct) =>
{
    var ok = await store.PingAsync(ct);
    return Results.Json(new { db = ok ? "connected" : "unavailable" }, statusCode: ok ? 200 : 503);
});

// ── auth: student accounts stored in MongoDB. Passwords are hashed server-side
//    (PBKDF2); the browser never receives or stores a password hash. ──
// Auth endpoints issue an HttpOnly signed cookie; the client only receives
// the user's display fields, never a bearer secret or password hash.

// Cheap sanity check for an email shape — not full RFC validation, just enough
// to reject obvious typos before we hit the database.
static bool LooksLikeEmail(string? e) =>
    !string.IsNullOrWhiteSpace(e) && e.Length <= 254 &&
    System.Text.RegularExpressions.Regex.IsMatch(e, @"^[^\s@]+@[^\s@]+\.[^\s@]+$");

// POST /api/auth/signup — create an account. Validates name/email/password,
// rejects duplicates (both by an upfront check and by catching the DB's unique-key
// error, in case two signups race), and stores only the PBKDF2 hash.
app.MapPost("/api/auth/signup", async (HttpContext ctx, AuthRequest body, UserStore store, CancellationToken ct) =>
{
    if (!store.Enabled)
        return Results.Json(new { error = "Account storage is unavailable. Check the MongoDB connection." }, statusCode: 503);

    var name = (body.Name ?? "").Trim();
    var email = (body.Email ?? "").Trim();
    if (string.IsNullOrEmpty(name)) return Results.Json(new { error = "Name is required." }, statusCode: 400);
    if (!LooksLikeEmail(email)) return Results.Json(new { error = "Enter a valid email address." }, statusCode: 400);
    if ((body.Password ?? "").Length < 8 || body.Password!.Length > 256) return Results.Json(new { error = "Password must be 8–256 characters." }, statusCode: 400);

    try
    {
        if (await store.FindByEmailAsync(email, ct) is not null)
            return Results.Json(new { error = "An account with that email already exists." }, statusCode: 409);

        var (user, recoveryCode) = await store.CreateWithRecoveryAsync(name, email, body.Password!, ct);
        await SignInStudent(ctx, user, body.Remember ?? true);
        return Results.Json(new { user = new { name = user.Name, email = user.Email }, recoveryCode });
    }
    catch (MongoDB.Driver.MongoWriteException e) when (e.WriteError?.Category == MongoDB.Driver.ServerErrorCategory.DuplicateKey)
    {
        return Results.Json(new { error = "An account with that email already exists." }, statusCode: 409);
    }
    catch (Exception)
    {
        return Results.Json(new { error = "Could not create the account." }, statusCode: 502);
    }
}).RequireRateLimiting("auth");

// POST /api/auth/login — verify email + password. We return the same generic
// "Invalid email or password." whether the email is unknown or the password is
// wrong, so we don't leak which emails have accounts.
app.MapPost("/api/auth/login", async (HttpContext ctx, AuthRequest body, UserStore store, CancellationToken ct) =>
{
    if (!store.Enabled)
        return Results.Json(new { error = "Account storage is unavailable. Check the MongoDB connection." }, statusCode: 503);

    var email = (body.Email ?? "").Trim();
    if (!LooksLikeEmail(email) || string.IsNullOrEmpty(body.Password))
        return Results.Json(new { error = "Enter your email and password." }, statusCode: 400);

    try
    {
        var user = await store.FindByEmailAsync(email, ct);
        if (user is null)
            return Results.Json(new { error = "Invalid email or password." }, statusCode: 401);

        if (!UserStore.VerifyPassword(body.Password!, user.PasswordHash))
        {
            // The recovery code can be typed as the password. It doesn't log in,
            // it sends the student to the reset screen.
            if (UserStore.CodeMatches(user, body.Password))
            {
                var (token, digest) = NewResetToken();
                if (await store.IssueRecoveryTokenAsync(user.Email, digest, ct))
                    return Results.Json(new { resetToken = token });
            }
            return Results.Json(new { error = "Invalid email or password." }, statusCode: 401);
        }

        await SignInStudent(ctx, user, body.Remember ?? false);
        // Older accounts get their first recovery code the next time they log in
        string? newCode = string.IsNullOrEmpty(user.RecoveryHash) ? await store.RotateRecoveryAsync(user.Email, ct) : null;
        return Results.Json(new { user = new { name = user.Name, email = user.Email }, recoveryCode = newCode });
    }
    catch (Exception)
    {
        return Results.Json(new { error = "Sign-in is temporarily unavailable." }, statusCode: 502);
    }
}).RequireRateLimiting("auth");

// ── authenticated identity (server-issued cookie, never a browser-supplied email) ──
static string? Student(HttpContext ctx) => ctx.User.Identity?.IsAuthenticated == true
    ? ctx.User.FindFirstValue(ClaimTypes.NameIdentifier) : null;

static Task SignInStudent(HttpContext ctx, User user, bool remember)
{
    var claims = new[]
    {
        new Claim(ClaimTypes.NameIdentifier, user.Email),
        new Claim(ClaimTypes.Name, user.Name),
        new Claim("authVersion", user.AuthVersion)
    };
    var principal = new ClaimsPrincipal(new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme));
    return ctx.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, principal,
        new AuthenticationProperties
        {
            IsPersistent = remember, ExpiresUtc = DateTimeOffset.UtcNow.Add(remember ? TimeSpan.FromDays(14) : TimeSpan.FromHours(12))
        });
}

app.MapGet("/api/auth/me", (HttpContext ctx) =>
{
    var email = Student(ctx);
    return email is null ? Results.Json(new { error = "Not signed in." }, statusCode: 401) :
        Results.Json(new { user = new { email, name = ctx.User.FindFirstValue(ClaimTypes.Name) } });
});
app.MapPost("/api/auth/logout", async (HttpContext ctx) =>
{
    await ctx.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
    return Results.Json(new { ok = true });
});

// Password reset: random 256-bit token, SHA-256 digest in MongoDB, 30 min expiry,
// atomic single use and session revocation by authVersion rotation.
app.MapPost("/api/auth/forgot-password", async (ForgotPasswordRequest body, UserStore users,
    ResetEmailSender sender, ILoggerFactory loggerFactory, CancellationToken ct) =>
{
    if (!users.Enabled || !sender.Enabled)
        return Results.Json(new { error = "Password-reset email is not configured or the account database is unavailable." }, statusCode: 503);
    if (!LooksLikeEmail(body.Email))
        return Results.Json(new { error = "Enter a valid email address." }, statusCode: 400);
    const string message = "If an account exists for this address, a reset link will be sent shortly.";
    try
    {
        var email = UserStore.Normalize(body.Email!);
        var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant();
        var digest = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
        if (await users.SetResetTokenAsync(email, digest, DateTime.UtcNow, ct))
        {
            try { await sender.SendAsync(email, token, ct); }
            catch (Exception ex) { loggerFactory.CreateLogger("PasswordReset").LogError(ex, "Reset email could not be delivered."); }
        }
    }
    catch (Exception ex)
    {
        loggerFactory.CreateLogger("PasswordReset").LogError(ex, "Reset request failed.");
    }
    return Results.Json(new { message });
}).RequireRateLimiting("auth");

// POST /api/auth/recover - email + recovery code. If they match, returns a reset token.
app.MapPost("/api/auth/recover", async (RecoverRequest body, UserStore users, CancellationToken ct) =>
{
    if (!users.Enabled) return Results.Json(new { error = "Account database unavailable." }, statusCode: 503);
    const string mismatch = "That email and recovery code don't match.";
    if (!LooksLikeEmail(body.Email) || string.IsNullOrWhiteSpace(body.Code))
        return Results.Json(new { error = mismatch }, statusCode: 400);
    try
    {
        var user = await users.FindByEmailAsync(body.Email!, ct);
        if (user is null || !UserStore.CodeMatches(user, body.Code))
            return Results.Json(new { error = mismatch }, statusCode: 401);
        var (token, digest) = NewResetToken();
        if (!await users.IssueRecoveryTokenAsync(user.Email, digest, ct))
            return Results.Json(new { error = mismatch }, statusCode: 401);
        return Results.Json(new { resetToken = token });
    }
    catch { return Results.Json(new { error = "Recovery is temporarily unavailable." }, statusCode: 503); }
}).RequireRateLimiting("auth");

static (string Token, string Digest) NewResetToken()
{
    var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant();
    return (token, Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token))));
}

app.MapPost("/api/auth/reset-password", async (ResetPasswordRequest body, UserStore users, CancellationToken ct) =>
{
    if (!users.Enabled) return Results.Json(new { error = "Account database unavailable." }, statusCode: 503);
    if (string.IsNullOrWhiteSpace(body.Token) || body.Token.Length != 64 ||
        !body.Token.All(Uri.IsHexDigit))
        return Results.Json(new { error = "Invalid or expired reset link." }, statusCode: 400);
    if ((body.Password ?? "").Length < 8 || body.Password!.Length > 256 || body.Password != body.Confirm)
        return Results.Json(new { error = "Use a matching password of 8–256 characters." }, statusCode: 400);
    var digest = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(body.Token.ToLowerInvariant())));
    try
    {
        var newCode = await users.ResetPasswordAsync(digest, body.Password!, ct);
        return newCode is not null ? Results.Json(new { ok = true, recoveryCode = newCode }) :
            Results.Json(new { error = "Invalid or expired reset link." }, statusCode: 400);
    }
    catch { return Results.Json(new { error = "Password could not be updated." }, statusCode: 503); }
}).RequireRateLimiting("auth");

// GET /api/game/profile — the student's economy snapshot (XP, coins, level,
// owned/equipped characters). Called by app.js / shop / collection UIs to render
// the HUD. The level/into/need numbers are derived from total XP, not stored.
app.MapGet("/api/game/profile", async (HttpContext ctx, GameStore game, CancellationToken ct) =>
{
    if (!game.Enabled) return Results.Json(new { error = "Game storage unavailable." }, statusCode: 503);
    var who = Student(ctx);
    if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    var p = await game.GetOrCreateAsync(who, ct);
    // level + progress within the level, computed from cumulative XP each time.
    var pr = GameStore.Progress(p.Xp);
    return Results.Json(new {
        email = p.Email, xp = p.Xp, coins = p.Coins,
        level = pr.Level, into = pr.Into, need = pr.Need,
        equipped = p.Equipped, owned = p.Owned,
    });
});

// POST /api/game/unlock — buy a character from the shop (shop.js). The server
// owns the price and does the spend atomically in GameStore.UnlockAsync, so the
// client can't lie about the cost or buy something it can't afford.
app.MapPost("/api/game/unlock", async (HttpContext ctx, GameCharRequest body, GameStore game, CancellationToken ct) =>
{
    if (!game.Enabled) return Results.Json(new { error = "Game storage unavailable." }, statusCode: 503);
    var who = Student(ctx);
    if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    if (string.IsNullOrWhiteSpace(body.CharacterId)) return Results.Json(new { error = "No character." }, statusCode: 400);
    var r = await game.UnlockAsync(who, body.CharacterId!.Trim(), ct);
    if (r.Reason == "unknown") return Results.Json(new { error = "Unknown character." }, statusCode: 400);
    return Results.Json(new { ok = r.Ok, reason = r.Reason, price = r.Price, coins = r.NewCoins, need = r.Need });
});

// POST /api/game/equip — set the student's active companion (collection.js).
// Only works if they already own it; returns 409 "not-owned" otherwise.
app.MapPost("/api/game/equip", async (HttpContext ctx, GameCharRequest body, GameStore game, CancellationToken ct) =>
{
    if (!game.Enabled) return Results.Json(new { error = "Game storage unavailable." }, statusCode: 503);
    var who = Student(ctx);
    if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    if (string.IsNullOrWhiteSpace(body.CharacterId)) return Results.Json(new { error = "No character." }, statusCode: 400);
    var ok = await game.EquipAsync(who, body.CharacterId!.Trim(), ct);
    return ok ? Results.Json(new { ok = true, equipped = body.CharacterId!.Trim() })
              : Results.Json(new { ok = false, reason = "not-owned" }, statusCode: 409);
});

// GET /api/game/ledger?kind=... — the student's recent reward/purchase history
// (the "Coin History" / "Scholar Progress" views). Optional ?kind filters to
// reward | purchase | level-bonus. Read-only; the ledger is the source of truth.
app.MapGet("/api/game/ledger", async (HttpContext ctx, string? kind, GameStore game, CancellationToken ct) =>
{
    if (!game.Enabled) return Results.Json(new { error = "Game storage unavailable." }, statusCode: 503);
    var who = Student(ctx);
    if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    var rows = await game.LedgerAsync(who, kind, 50, ct);
    return Results.Json(rows.Select(l => new { l.Kind, l.Type, l.Label, l.Xp, l.Coins, l.Day, l.At }));
});

// ── assignments: per-student CRUD + completion reward ──
// All of these are called by the assignments UI (assignments.js). Every route
// scopes to the authenticated cookie's email, so students only see their rows.

// GET /api/assignments — list this student's assignments (sorted by due date).
app.MapGet("/api/assignments", async (HttpContext ctx, AssignmentStore store, CancellationToken ct) =>
{
    if (!store.Enabled) return Results.Json(new { error = "Storage unavailable." }, statusCode: 503);
    var who = Student(ctx); if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    return Results.Json(await store.ListAsync(who, ct));
});

// POST /api/assignments — create a new assignment. Title is the only required field.
app.MapPost("/api/assignments", async (HttpContext ctx, AssignmentDto body, AssignmentStore store, CancellationToken ct) =>
{
    if (!store.Enabled) return Results.Json(new { error = "Storage unavailable." }, statusCode: 503);
    var who = Student(ctx); if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    if (string.IsNullOrWhiteSpace(body.Title)) return Results.Json(new { error = "Title is required." }, statusCode: 400);
    return Results.Json(await store.CreateAsync(who, body, ct));
});

// PUT /api/assignments/{id} — edit an existing assignment (full replace of fields).
app.MapPut("/api/assignments/{id}", async (HttpContext ctx, string id, AssignmentDto body, AssignmentStore store, CancellationToken ct) =>
{
    if (!store.Enabled) return Results.Json(new { error = "Storage unavailable." }, statusCode: 503);
    var who = Student(ctx); if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    if (string.IsNullOrWhiteSpace(body.Title)) return Results.Json(new { error = "Title is required." }, statusCode: 400);
    var a = await store.UpdateAsync(who, id, body, ct);
    return a is null ? Results.Json(new { error = "Not found." }, statusCode: 404) : Results.Json(a);
});

// DELETE /api/assignments/{id} — remove an assignment.
app.MapDelete("/api/assignments/{id}", async (HttpContext ctx, string id, AssignmentStore store, CancellationToken ct) =>
{
    if (!store.Enabled) return Results.Json(new { error = "Storage unavailable." }, statusCode: 503);
    var who = Student(ctx); if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    var ok = await store.DeleteAsync(who, id, ct);
    return ok ? Results.Json(new { ok = true }) : Results.Json(new { error = "Not found." }, statusCode: 404);
});

// POST /api/assignments/{id}/complete — mark done AND pay out the reward in one
// call. We award with type "assignment" and refId = the assignment id, so the
// ledger's unique (email,type,refId) index means completing the same assignment
// again (e.g. reopen → complete, or a double-click) never pays twice. We return
// both the reward result and a fresh profile so the UI can update the HUD at once.
app.MapPost("/api/assignments/{id}/complete", async (HttpContext ctx, string id, AssignmentStore store, GameStore game, CancellationToken ct) =>
{
    if (!store.Enabled || !game.Enabled) return Results.Json(new { error = "Storage unavailable." }, statusCode: 503);
    var who = Student(ctx); if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    var a = await store.SetStatusAsync(who, id, true, ct);
    if (a is null) return Results.Json(new { error = "Not found." }, statusCode: 404);
    var reward = await game.AwardAsync(who, "assignment", id!, $"Completed: {a.Title}", ct);
    var p = await game.GetOrCreateAsync(who, ct);
    var pr = GameStore.Progress(p.Xp);
    return Results.Json(new {
        assignment = a, reward,
        profile = new { coins = p.Coins, xp = p.Xp, level = pr.Level, into = pr.Into, need = pr.Need },
    });
});

// POST /api/assignments/{id}/reopen — flip a completed assignment back to active.
// Note: no coins are clawed back, and because the reward ledger is keyed on the
// assignment id, re-completing it later still won't pay a second time.
app.MapPost("/api/assignments/{id}/reopen", async (HttpContext ctx, string id, AssignmentStore store, CancellationToken ct) =>
{
    if (!store.Enabled) return Results.Json(new { error = "Storage unavailable." }, statusCode: 503);
    var who = Student(ctx); if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    var a = await store.SetStatusAsync(who, id, false, ct);
    return a is null ? Results.Json(new { error = "Not found." }, statusCode: 404) : Results.Json(a);
});

// POST /api/assignments/{id}/duplicate — copy an assignment (new id, "(copy)"
// title, subtasks reset to not-done). The copy has a brand-new id, so completing
// it earns its own reward — that's intentional, it's a separate task.
app.MapPost("/api/assignments/{id}/duplicate", async (HttpContext ctx, string id, AssignmentStore store, CancellationToken ct) =>
{
    if (!store.Enabled) return Results.Json(new { error = "Storage unavailable." }, statusCode: 503);
    var who = Student(ctx); if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    var a = await store.DuplicateAsync(who, id, ct);
    return a is null ? Results.Json(new { error = "Not found." }, statusCode: 404) : Results.Json(a);
});

// ── classes: per-student CRUD (notes/resources/grades embedded) ──
// Called by the classes UI (classes.js). A class carries its notes, resources,
// and grade items inline, so the PUT below replaces those whole lists at once.

// GET /api/classes — list this student's classes (sorted by name).
app.MapGet("/api/classes", async (HttpContext ctx, ClassStore store, CancellationToken ct) =>
{
    if (!store.Enabled) return Results.Json(new { error = "Storage unavailable." }, statusCode: 503);
    var who = Student(ctx); if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    return Results.Json(await store.ListAsync(who, ct));
});

// POST /api/classes — create a class. Name is required; color defaults if blank.
app.MapPost("/api/classes", async (HttpContext ctx, ClassDto body, ClassStore store, CancellationToken ct) =>
{
    if (!store.Enabled) return Results.Json(new { error = "Storage unavailable." }, statusCode: 503);
    var who = Student(ctx); if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    if (string.IsNullOrWhiteSpace(body.Name)) return Results.Json(new { error = "Class name is required." }, statusCode: 400);
    return Results.Json(await store.CreateAsync(who, body, ct));
});

// PUT /api/classes/{id} — edit a class, including its notes/resources/grades lists.
app.MapPut("/api/classes/{id}", async (HttpContext ctx, string id, ClassDto body, ClassStore store, CancellationToken ct) =>
{
    if (!store.Enabled) return Results.Json(new { error = "Storage unavailable." }, statusCode: 503);
    var who = Student(ctx); if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    if (string.IsNullOrWhiteSpace(body.Name)) return Results.Json(new { error = "Class name is required." }, statusCode: 400);
    var c = await store.UpdateAsync(who, id, body, ct);
    return c is null ? Results.Json(new { error = "Not found." }, statusCode: 404) : Results.Json(c);
});

// DELETE /api/classes/{id} — remove a class.
app.MapDelete("/api/classes/{id}", async (HttpContext ctx, string id, ClassStore store, CancellationToken ct) =>
{
    if (!store.Enabled) return Results.Json(new { error = "Storage unavailable." }, statusCode: 503);
    var who = Student(ctx); if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    var ok = await store.DeleteAsync(who, id, ct);
    return ok ? Results.Json(new { ok = true }) : Results.Json(new { error = "Not found." }, statusCode: 404);
});

// ── schedule upload (R05): parse → preview → confirm ──
// Called by the "Import schedule" button in classes.js. The browser reads the
// .csv/.ics file as text and posts it here. Preview never writes to the database;
// the student reviews/edits the rows, then confirms with POST /api/classes/import.

// POST /api/classes/import/preview — { fileName, content } → { rows, errors }.
// Rows already in the student's classes come back with duplicate = true.
app.MapPost("/api/classes/import/preview", async (HttpContext ctx, SchedulePreviewRequest body, ClassStore store, CancellationToken ct) =>
{
    if (!store.Enabled) return Results.Json(new { error = "Storage unavailable." }, statusCode: 503);
    var who = Student(ctx); if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    // .docx arrives as base64; text formats arrive as text. Either way the parser reads plain text.
    if (!DocumentText.TryExtract(body.FileName, body.Content, body.Base64, out var text, out var readError))
        return Results.Json(new { error = readError }, statusCode: 400);
    var asText = Path.GetExtension(body.FileName ?? "").Equals(".docx", StringComparison.OrdinalIgnoreCase) ? "schedule.txt" : body.FileName;
    var parsed = ScheduleImporter.Parse(asText, text);
    if (parsed.Rows.Count == 0)
        return Results.Json(new { error = parsed.Errors.FirstOrDefault() ?? "No classes were found in the file.", errors = parsed.Errors }, statusCode: 400);
    ScheduleImporter.MarkDuplicates(parsed.Rows, await store.ListAsync(who, ct));
    return Results.Json(new { rows = parsed.Rows, errors = parsed.Errors });
});

// POST /api/classes/import — { classes: [rows from the preview] } → { created, skipped }.
// Rows are re-validated server-side; ones that already exist are skipped, not duplicated.
app.MapPost("/api/classes/import", async (HttpContext ctx, ScheduleImportRequest body, ClassStore store, CancellationToken ct) =>
{
    if (!store.Enabled) return Results.Json(new { error = "Storage unavailable." }, statusCode: 503);
    var who = Student(ctx); if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    if (body.Classes is null || body.Classes.Count == 0)
        return Results.Json(new { error = "Choose at least one class to import." }, statusCode: 400);
    if (body.Classes.Count > ScheduleImporter.MaxRows)
        return Results.Json(new { error = $"Import at most {ScheduleImporter.MaxRows} classes at a time." }, statusCode: 400);
    var (toCreate, skipped) = ScheduleImporter.PlanImport(body.Classes, await store.ListAsync(who, ct));
    var created = new List<ClassItem>();
    foreach (var dto in toCreate) created.Add(await store.CreateAsync(who, dto, ct));
    return Results.Json(new { created, skipped });
});

// ── syllabus upload: parse → preview → confirm ──
// The drop box in My Classes posts a syllabus (.docx as base64, or text). Preview reads the
// dated work out of it and writes nothing; the student reviews it, then confirms.

// POST /api/syllabus/preview — { fileName, content?, base64?, localNow } → { code, name, term, instructor,
// classRow, items, errors, ignoredLines }. Items already on the calendar come back with duplicate = true.
app.MapPost("/api/syllabus/preview", async (HttpContext ctx, SyllabusPreviewRequest body, AssignmentStore assignments,
    EventStore events, ClassStore classes, CancellationToken ct) =>
{
    if (!assignments.Enabled || !events.Enabled || !classes.Enabled) return Results.Json(new { error = "Storage unavailable." }, statusCode: 503);
    var who = Student(ctx); if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    if (!DocumentText.TryExtract(body.FileName, body.Content, body.Base64, out var text, out var readError))
        return Results.Json(new { error = readError }, statusCode: 400);
    // The browser sends its own date because the server doesn't know the student's time zone.
    var today = DateTime.TryParseExact((body.LocalNow ?? "")[..Math.Min(10, (body.LocalNow ?? "").Length)], "yyyy-MM-dd",
        System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out var d) ? d : DateTime.UtcNow.Date;
    var parsed = SyllabusParser.Parse(text, today);
    if (parsed.Items.Count == 0)
        return Results.Json(new { error = parsed.Errors.FirstOrDefault() ?? "No dated work was found.", errors = parsed.Errors }, statusCode: 400);
    SyllabusParser.MarkDuplicates(parsed.Items, await assignments.ListAsync(who, ct), await events.ListAsync(who, ct));
    if (parsed.ClassRow is not null) ScheduleImporter.MarkDuplicates(new List<ScheduleRow> { parsed.ClassRow }, await classes.ListAsync(who, ct));
    return Results.Json(parsed);
});

// POST /api/syllabus/import — { className, items, newClass? } → { assignments, events, classCreated, skipped }.
// Items are re-validated; ones that already exist are skipped. Assignments and projects show on the
// calendar on their due date; quizzes and exams are created as calendar events.
app.MapPost("/api/syllabus/import", async (HttpContext ctx, SyllabusImportRequest body, AssignmentStore assignments,
    EventStore events, ClassStore classes, CancellationToken ct) =>
{
    if (!assignments.Enabled || !events.Enabled || !classes.Enabled) return Results.Json(new { error = "Storage unavailable." }, statusCode: 503);
    var who = Student(ctx); if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    if (body.Items is null || body.Items.Count == 0) return Results.Json(new { error = "Choose at least one item to add." }, statusCode: 400);
    if (body.Items.Count > SyllabusParser.MaxItems) return Results.Json(new { error = $"Add at most {SyllabusParser.MaxItems} items at a time." }, statusCode: 400);

    ClassItem? madeClass = null;
    var className = (body.ClassName ?? "").Trim();
    if (body.NewClass is not null)
    {
        var (toCreate, _) = ScheduleImporter.PlanImport(new[] { body.NewClass }, await classes.ListAsync(who, ct));
        if (toCreate.Count == 1) { madeClass = await classes.CreateAsync(who, toCreate[0], ct); className = madeClass.Name; }
        else if (className == "") className = (body.NewClass.Name ?? "").Trim();
    }

    var (newAssignments, newEvents, skipped) = SyllabusParser.PlanImport(body.Items, className,
        await assignments.ListAsync(who, ct), await events.ListAsync(who, ct));
    var madeAssignments = new List<Assignment>(); var madeEvents = new List<CalEvent>();
    foreach (var a in newAssignments) madeAssignments.Add(await assignments.CreateAsync(who, a, ct));
    foreach (var e in newEvents) madeEvents.Add(await events.CreateAsync(who, e, ct));
    return Results.Json(new { assignments = madeAssignments, events = madeEvents, classCreated = madeClass, skipped });
});

// ── dashboard ──
// GET /api/dashboard?localNow=yyyy-MM-ddTHH:mm&days=7 — upcoming class meetings,
// due/overdue assignments and study sessions, aggregated by DashboardBuilder.
// The browser sends its local time because the server doesn't know the student's time zone.
app.MapGet("/api/dashboard", async (HttpContext ctx, string? localNow, int? days,
    ClassStore classes, AssignmentStore assignments, EventStore events, CancellationToken ct) =>
{
    var who = Student(ctx); if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    if (!classes.Enabled || !assignments.Enabled || !events.Enabled)
        return Results.Json(new { error = "Storage unavailable." }, statusCode: 503);
    if (!DateTime.TryParseExact(localNow, "yyyy-MM-ddTHH:mm", System.Globalization.CultureInfo.InvariantCulture,
        System.Globalization.DateTimeStyles.None, out var now))
        return Results.Json(new { error = "localNow (yyyy-MM-ddTHH:mm) is required." }, statusCode: 400);
    if (days is < 1 or > DashboardBuilder.MaxDays)
        return Results.Json(new { error = $"days must be 1–{DashboardBuilder.MaxDays}." }, statusCode: 400);
    var vm = DashboardBuilder.Build(now, days ?? DashboardBuilder.DefaultDays,
        await classes.ListAsync(who, ct), await assignments.ListAsync(who, ct), await events.ListAsync(who, ct));
    return Results.Json(vm);
});

// ── study: reward-earning actions (server enforces thresholds + daily limits) ──
// These are called by the study tools (tutor.js). The browser can only *ask* for
// a reward; GameStore decides whether to grant it (daily limits, idempotency).
// The pattern below is: don't trust a "minutes/questions done" claim for free —
// each endpoint checks a minimum, and GameStore caps how many times per day it pays.

// Small helper: run the award, then hand back the reward result plus a refreshed
// profile (coins/xp/level) so the client can update the HUD from one response.
static async Task<IResult> AwardBack(GameStore game, string who, string type, string refId, string label, CancellationToken ct)
{
    var r = await game.AwardAsync(who, type, refId, label, ct);
    var p = await game.GetOrCreateAsync(who, ct);
    var pr = GameStore.Progress(p.Xp);
    return Results.Json(new { reward = r, profile = new { coins = p.Coins, xp = p.Xp, level = pr.Level, into = pr.Into, need = pr.Need } });
}

// POST /api/study/session — 20 focused study minutes → +20 XP / +10 coins (3/day).
// The client reports an active-time chunk (body.Seconds); we reject anything under
// 20 min. The real integrity guard is the per-day cap in GameStore, not a proof of
// wall-clock time — so even a faked timer can't farm unlimited coins.
app.MapPost("/api/study/session", async (HttpContext ctx, StudySessionReq body, GameStore game, CancellationToken ct) =>
{
    if (!game.Enabled) return Results.Json(new { error = "Game storage unavailable." }, statusCode: 503);
    var who = Student(ctx); if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    if ((body.Seconds ?? 0) < 20 * 60 || string.IsNullOrWhiteSpace(body.RefId))
        return Results.Json(new { reward = new { awarded = false, reason = "below-threshold" } });
    return await AwardBack(game, who, "study", body.RefId!, "20 focused study minutes", ct);
});

// POST /api/study/quiz-done — finishing a quiz of 5+ questions → +25 XP / +15 coins
// (3/day). refId identifies the quiz so the same quiz only pays once.
app.MapPost("/api/study/quiz-done", async (HttpContext ctx, QuizDoneReq body, GameStore game, CancellationToken ct) =>
{
    if (!game.Enabled) return Results.Json(new { error = "Game storage unavailable." }, statusCode: 503);
    var who = Student(ctx); if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    if ((body.QuestionCount ?? 0) < 5 || string.IsNullOrWhiteSpace(body.RefId))
        return Results.Json(new { reward = new { awarded = false, reason = "below-threshold" } });
    return await AwardBack(game, who, "quiz", body.RefId!, "Finished a quiz", ct);
});

// POST /api/study/flashcards-done — reviewing 10+ cards → +15 XP / +5 coins (2/day).
app.MapPost("/api/study/flashcards-done", async (HttpContext ctx, FlashDoneReq body, GameStore game, CancellationToken ct) =>
{
    if (!game.Enabled) return Results.Json(new { error = "Game storage unavailable." }, statusCode: 503);
    var who = Student(ctx); if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    if ((body.Reviewed ?? 0) < 10 || string.IsNullOrWhiteSpace(body.RefId))
        return Results.Json(new { reward = new { awarded = false, reason = "below-threshold" } });
    return await AwardBack(game, who, "flashcards", body.RefId!, "Reviewed 10 flashcards", ct);
});

// POST /api/academics/gen-quiz — AI multiple-choice quiz generator (tutor.js).
// Needs ANTHROPIC_API_KEY, like gen-deck. We validate each question hard: 4 options,
// a clamped 0-3 answer index — so a malformed model response can't crash the quiz UI.
app.MapPost("/api/academics/gen-quiz", async (GenQuizRequest body, AnthropicClient client, CancellationToken ct) =>
{
    var subject = (body.Subject ?? "").Trim();
    if (string.IsNullOrEmpty(subject)) return Results.Json(new { error = "no subject" }, statusCode: 400);
    var count = Math.Max(5, Math.Min(15, body.Count ?? 6));
    var diff = string.IsNullOrWhiteSpace(body.Difficulty) ? "medium" : body.Difficulty!.Trim();

    var sys = string.Join("\n",
        "You write accurate multiple-choice quiz questions for an undergraduate student.",
        "Output ONLY a JSON array of objects {\"q\":string,\"options\":[4 strings],\"answer\":integer index 0-3,\"why\":string}.",
        "Exactly 4 options each, one correct. 'why' briefly explains the correct answer. No prose, no markdown, no code fences.");
    var user = $"Generate {count} {diff}-difficulty multiple-choice questions about: {subject}. Return ONLY the JSON array.";
    try
    {
        var text = await client.CreateMessageAsync(3000, sys, new[] { new AnthropicClient.ChatMessage("user", user) }, ct);
        if (string.IsNullOrEmpty(text)) throw new InvalidOperationException("quiz-gen answered empty");
        var match = System.Text.RegularExpressions.Regex.Match(text, @"\[[\s\S]*\]");
        using var doc = JsonDocument.Parse(match.Success ? match.Value : text);
        var qs = new List<object>();
        foreach (var el in doc.RootElement.EnumerateArray())
        {
            if (el.ValueKind != JsonValueKind.Object) continue;
            if (!el.TryGetProperty("q", out var q) || q.ValueKind != JsonValueKind.String) continue;
            if (!el.TryGetProperty("options", out var opts) || opts.ValueKind != JsonValueKind.Array) continue;
            var options = opts.EnumerateArray().Where(o => o.ValueKind == JsonValueKind.String).Select(o => o.GetString()!).ToList();
            if (options.Count < 4) continue;
            var ans = el.TryGetProperty("answer", out var a) && a.ValueKind == JsonValueKind.Number ? a.GetInt32() : 0;
            var why = el.TryGetProperty("why", out var w) && w.ValueKind == JsonValueKind.String ? w.GetString() : "";
            qs.Add(new { q = q.GetString(), options = options.Take(4), answer = Math.Clamp(ans, 0, 3), why });
        }
        if (qs.Count == 0) throw new InvalidOperationException("model returned no valid questions");
        return Results.Json(new { questions = qs });
    }
    catch (Exception e) { return Results.Json(new { error = $"quiz-gen failed: {e.Message}" }, statusCode: 502); }
});

// ── calendar events: per-student CRUD ──
// Called by the calendar UI (calendar.js). Only custom events live here; the
// calendar also shows assignment due dates and class meetings, but those are
// derived on the client from the assignments/classes it already loaded.

// GET /api/events — list this student's custom calendar events (sorted by date).
app.MapGet("/api/events", async (HttpContext ctx, EventStore store, CancellationToken ct) =>
{
    if (!store.Enabled) return Results.Json(new { error = "Storage unavailable." }, statusCode: 503);
    var who = Student(ctx); if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    return Results.Json(await store.ListAsync(who, ct));
});
// POST /api/events — create an event. Title and date are both required.
app.MapPost("/api/events", async (HttpContext ctx, EventDto body, EventStore store, CancellationToken ct) =>
{
    if (!store.Enabled) return Results.Json(new { error = "Storage unavailable." }, statusCode: 503);
    var who = Student(ctx); if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    if (string.IsNullOrWhiteSpace(body.Title)) return Results.Json(new { error = "Title is required." }, statusCode: 400);
    if (string.IsNullOrWhiteSpace(body.Date)) return Results.Json(new { error = "Date is required." }, statusCode: 400);
    return Results.Json(await store.CreateAsync(who, body, ct));
});
// PUT /api/events/{id} — edit an event.
app.MapPut("/api/events/{id}", async (HttpContext ctx, string id, EventDto body, EventStore store, CancellationToken ct) =>
{
    if (!store.Enabled) return Results.Json(new { error = "Storage unavailable." }, statusCode: 503);
    var who = Student(ctx); if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    if (string.IsNullOrWhiteSpace(body.Title)) return Results.Json(new { error = "Title is required." }, statusCode: 400);
    var e = await store.UpdateAsync(who, id, body, ct);
    return e is null ? Results.Json(new { error = "Not found." }, statusCode: 404) : Results.Json(e);
});
// DELETE /api/events/{id} — remove an event.
app.MapDelete("/api/events/{id}", async (HttpContext ctx, string id, EventStore store, CancellationToken ct) =>
{
    if (!store.Enabled) return Results.Json(new { error = "Storage unavailable." }, statusCode: 503);
    var who = Student(ctx); if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    var ok = await store.DeleteAsync(who, id, ct);
    return ok ? Results.Json(new { ok = true }) : Results.Json(new { error = "Not found." }, statusCode: 404);
});

// ── study planner R09–R12 ──
app.MapGet("/api/study/availability", async (HttpContext ctx, StudyAvailabilityStore store, CancellationToken ct) =>
{
    var who = Student(ctx); if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    if (!store.Enabled) return Results.Json(new { error = "Storage unavailable." }, statusCode: 503);
    return Results.Json(new { windows = await store.GetAsync(who, ct) });
});
app.MapPut("/api/study/availability", async (HttpContext ctx, AvailabilityRequest body,
    StudyAvailabilityStore store, CancellationToken ct) =>
{
    var who = Student(ctx); if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    if (!store.Enabled) return Results.Json(new { error = "Storage unavailable." }, statusCode: 503);
    var error = StudyPlanner.ValidateWindows(body.Windows);
    if (error is not null) return Results.Json(new { error }, statusCode: 400);
    await store.SaveAsync(who, body.Windows!, ct);
    return Results.Json(new { windows = body.Windows });
});
app.MapPost("/api/study/recommendations", async (HttpContext ctx, RecommendationsRequest body,
    StudyAvailabilityStore availability, AssignmentStore assignments, ClassStore classes, EventStore events, CancellationToken ct) =>
{
    var who = Student(ctx); if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    if (!availability.Enabled || !assignments.Enabled || !classes.Enabled || !events.Enabled)
        return Results.Json(new { error = "Storage unavailable." }, statusCode: 503);
    if (!StudyPlanner.Date(body.StartDate, out var start) || start.Year < 2000 || start.Year > 2100 || body.Days is < 1 or > 14)
        return Results.Json(new { error = "Choose a valid start date and a 1–14 day range." }, statusCode: 400);
    var days = body.Days ?? 7;
    if (!DateTime.TryParseExact(body.LocalNow, "yyyy-MM-ddTHH:mm", System.Globalization.CultureInfo.InvariantCulture,
        System.Globalization.DateTimeStyles.None, out var now))
        return Results.Json(new { error = "Local date and time are required." }, statusCode: 400);
    var a = await assignments.ListAsync(who, ct);
    var c = await classes.ListAsync(who, ct);
    var e = await events.ListAsync(who, ct);
    var w = await availability.GetAsync(who, ct);
    return Results.Json(new { suggestions = StudyPlanner.Recommend(start, days, now, w, a, c, e) });
});
app.MapGet("/api/study/planned", async (HttpContext ctx, EventStore events, CancellationToken ct) =>
{
    var who = Student(ctx); if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    if (!events.Enabled) return Results.Json(new { error = "Storage unavailable." }, statusCode: 503);
    return Results.Json((await events.ListAsync(who, ct)).Where(e => e.Source == "planner"));
});
app.MapPost("/api/study/planned", async (HttpContext ctx, PlannedSessionRequest body,
    AssignmentStore assignments, ClassStore classes, EventStore events, CancellationToken ct) =>
{
    var who = Student(ctx); if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    if (!assignments.Enabled || !classes.Enabled || !events.Enabled)
        return Results.Json(new { error = "Storage unavailable." }, statusCode: 503);
    if (!StudyPlanner.ValidSession(body, out var error)) return Results.Json(new { error }, statusCode: 400);
    var a = body.AssignmentId is null ? null : await assignments.GetAsync(who, body.AssignmentId, ct);
    if (a is null || a.Status == "completed") return Results.Json(new { error = "Assignment not found or completed." }, statusCode: 404);
    StudyPlanner.Date(body.Date, out var date);
    StudyPlanner.Time(body.Start, out var start); StudyPlanner.Time(body.End, out var end);
    if (StudyPlanner.Conflicts(date, start, end, await classes.ListAsync(who, ct), await events.ListAsync(who, ct)))
        return Results.Json(new { error = "That time conflicts with a class or calendar event." }, statusCode: 409);
    return Results.Json(await events.CreatePlannedAsync(who, a, body.Date!, body.Start!, body.End!, ct));
});
app.MapPut("/api/study/planned/{id}", async (HttpContext ctx, string id, PlannedSessionRequest body,
    AssignmentStore assignments, ClassStore classes, EventStore events, CancellationToken ct) =>
{
    var who = Student(ctx); if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    if (!assignments.Enabled || !classes.Enabled || !events.Enabled)
        return Results.Json(new { error = "Storage unavailable." }, statusCode: 503);
    var old = await events.GetAsync(who, id);
    if (old is null || old.Source != "planner") return Results.Json(new { error = "Not found." }, statusCode: 404);
    if (!StudyPlanner.ValidSession(body, out var error)) return Results.Json(new { error }, statusCode: 400);
    var a = await assignments.GetAsync(who, old.AssignmentId ?? "");
    if (a is null) return Results.Json(new { error = "Assignment not found." }, statusCode: 404);
    StudyPlanner.Date(body.Date, out var date);
    StudyPlanner.Time(body.Start, out var start); StudyPlanner.Time(body.End, out var end);
    if (StudyPlanner.Conflicts(date, start, end, await classes.ListAsync(who, ct), await events.ListAsync(who, ct), id))
        return Results.Json(new { error = "That time conflicts with a class or calendar event." }, statusCode: 409);
    var dto = new EventDto(old.Title, "study", old.Class, body.Date, body.Start, body.End, "none", old.Reminder, old.Notes);
    var updated = await events.UpdateAsync(who, id, dto, ct);
    return updated is null ? Results.Json(new { error = "Not found." }, statusCode: 404) : Results.Json(updated);
});
app.MapDelete("/api/study/planned/{id}", async (HttpContext ctx, string id, EventStore events, CancellationToken ct) =>
{
    var who = Student(ctx); if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    if (!events.Enabled) return Results.Json(new { error = "Storage unavailable." }, statusCode: 503);
    var e = await events.GetAsync(who, id, ct);
    if (e is null || e.Source != "planner") return Results.Json(new { error = "Not found." }, statusCode: 404);
    return Results.Json(new { ok = await events.DeleteAsync(who, id, ct) });
});

// ── weekly study goal ──
// GET /api/study/weekly — progress toward this week's goal: how many study
// sessions completed, the target, and whether the weekly bonus was already
// claimed. The UI uses this to show the progress bar and enable/disable "claim".
app.MapGet("/api/study/weekly", async (HttpContext ctx, GameStore game, CancellationToken ct) =>
{
    if (!game.Enabled) return Results.Json(new { error = "Game storage unavailable." }, statusCode: 503);
    var who = Student(ctx); if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    var count = await game.StudySessionsThisWeekAsync(who, ct);
    var claimed = await game.HasWeeklyAsync(who, GameStore.WeekStart(), ct);
    return Results.Json(new { count, goal = GameStore.WeeklyGoalSessions, claimed, weekStart = GameStore.WeekStart() });
});
// POST /api/study/weekly — claim the weekly bonus (+100 XP / +50 coins). We
// recount sessions server-side and refuse if the goal isn't met ("not-met"). The
// refId is the week-start date, so the bonus can only be claimed once per week.
app.MapPost("/api/study/weekly", async (HttpContext ctx, GameStore game, CancellationToken ct) =>
{
    if (!game.Enabled) return Results.Json(new { error = "Game storage unavailable." }, statusCode: 503);
    var who = Student(ctx); if (who is null) return Results.Json(new { error = "Not signed in." }, statusCode: 401);
    var count = await game.StudySessionsThisWeekAsync(who, ct);
    if (count < GameStore.WeeklyGoalSessions)
        return Results.Json(new { reward = new { awarded = false, reason = "not-met" }, count, goal = GameStore.WeeklyGoalSessions });
    return await AwardBack(game, who, "weekly", GameStore.WeekStart(), "Met weekly study goal", ct);
});

// SPA-style fallback: any request that didn't match an /api route above serves
// index.html, so client-side navigation (deep links, refresh) loads the app shell.
app.MapFallbackToFile("index.html");

app.Run();

// ── request contracts ──
// These records are just the shapes the browser POSTs as JSON. Minimal API binds
// the request body to them automatically; fields are nullable so missing/garbage
// input lands as null and gets validated in the handler rather than throwing.
record GenDeckRequest(string? Subject, int? Count, string[]? Avoid);
record ScholarHistoryItem(string? Role, string? Content);
record ScholarRequest(string? Message, ScholarHistoryItem[]? History, string? Class, string? Target);
record AuthRequest(string? Name, string? Email, string? Password, bool? Remember = null);
record ForgotPasswordRequest(string? Email);
record ResetPasswordRequest(string? Token, string? Password, string? Confirm);
record RecoverRequest(string? Email, string? Code);
record GameCharRequest(string? CharacterId);
record StudySessionReq(string? RefId, int? Seconds);
record QuizDoneReq(string? RefId, int? QuestionCount);
record FlashDoneReq(string? RefId, int? Reviewed);
record GenQuizRequest(string? Subject, int? Count, string? Difficulty);
