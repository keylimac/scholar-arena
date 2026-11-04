using System.Net.Http.Headers;
using System.Net.Http.Json;

namespace ScholarArena.Services;

/// <summary>Sends password reset links through Resend. Configured only on the server.</summary>
public sealed class ResetEmailSender(HttpClient client, IConfiguration config, ILogger<ResetEmailSender> log)
{
    public bool Enabled => !string.IsNullOrWhiteSpace(config["RESEND_API_KEY"]) &&
        !string.IsNullOrWhiteSpace(config["RESET_FROM_EMAIL"]) &&
        Uri.TryCreate(config["PUBLIC_BASE_URL"], UriKind.Absolute, out var baseUri) &&
        (baseUri.Scheme == Uri.UriSchemeHttps ||
         (baseUri.Scheme == Uri.UriSchemeHttp && baseUri.IsLoopback));

    public async Task SendAsync(string email, string token, CancellationToken ct)
    {
        if (!Enabled) throw new InvalidOperationException("Password-reset email is not configured.");
        // Never use the incoming Host header to build a reset link.
        var link = config["PUBLIC_BASE_URL"]!.TrimEnd('/') + "/reset-password.html?token=" + Uri.EscapeDataString(token);
        using var req = new HttpRequestMessage(HttpMethod.Post, "https://api.resend.com/emails");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", config["RESEND_API_KEY"]);
        req.Content = JsonContent.Create(new
        {
            from = config["RESET_FROM_EMAIL"],
            to = new[] { email },
            subject = "Reset your Scholar Arena password",
            text = $"A password reset was requested for Scholar Arena.\n\nUse this link within 30 minutes: {link}\n\nIf you did not request it, ignore this message."
        });
        using var response = await client.SendAsync(req, ct);
        if (!response.IsSuccessStatusCode)
        {
            log.LogWarning("Reset email provider returned status {Status}.", (int)response.StatusCode);
            throw new HttpRequestException("Reset email could not be sent.");
        }
    }
}
