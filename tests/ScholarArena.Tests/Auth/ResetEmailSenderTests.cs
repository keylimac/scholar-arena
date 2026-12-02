using System.Net;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;

namespace ScholarArena.Tests.Auth;

/// <summary>
/// ResetEmailSender — only sends when fully configured, never builds links from an
/// attacker-controlled host, and requires HTTPS outside localhost.
/// </summary>
public class ResetEmailSenderTests
{
    private sealed class CaptureHandler(HttpStatusCode status) : HttpMessageHandler
    {
        public HttpRequestMessage? Request;
        public string? Body;
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Request = request;
            Body = request.Content is null ? null : await request.Content.ReadAsStringAsync(ct);
            return new HttpResponseMessage(status);
        }
    }

    private static ResetEmailSender Sender(Dictionary<string, string?> settings, CaptureHandler? handler = null) =>
        new(new HttpClient(handler ?? new CaptureHandler(HttpStatusCode.OK)),
            new ConfigurationBuilder().AddInMemoryCollection(settings).Build(),
            NullLogger<ResetEmailSender>.Instance);

    private static Dictionary<string, string?> Good(string baseUrl = "https://arena.etsu.edu") => new()
    {
        ["RESEND_API_KEY"] = "re_test_key",
        ["RESET_FROM_EMAIL"] = "Scholar Arena <noreply@etsu.edu>",
        ["PUBLIC_BASE_URL"] = baseUrl,
    };

    [Fact]
    public void Enabled_when_key_sender_and_https_base_url_are_set()
    {
        Assert.True(Sender(Good()).Enabled);
    }

    [Theory]
    [InlineData("RESEND_API_KEY")]
    [InlineData("RESET_FROM_EMAIL")]
    [InlineData("PUBLIC_BASE_URL")]
    public void Disabled_when_any_setting_is_missing(string missing)
    {
        var s = Good(); s[missing] = "  ";
        Assert.False(Sender(s).Enabled);
    }

    [Theory]
    [InlineData("http://arena.etsu.edu", false)]   // plain HTTP on a real host would leak the token
    [InlineData("http://localhost:5000", true)]    // fine for local dev
    [InlineData("http://127.0.0.1:5000", true)]
    [InlineData("ftp://arena.etsu.edu", false)]
    [InlineData("not a url", false)]
    [InlineData("/relative/path", false)]
    public void Base_url_must_be_https_unless_loopback(string url, bool expected)
    {
        Assert.Equal(expected, Sender(Good(url)).Enabled);
    }

    [Fact]
    public async Task Sends_one_link_built_from_the_configured_base_url()
    {
        var handler = new CaptureHandler(HttpStatusCode.OK);
        var token = new string('a', 64);
        await Sender(Good("https://arena.etsu.edu/"), handler).SendAsync("student@etsu.edu", token, CancellationToken.None);

        Assert.NotNull(handler.Request);
        Assert.Equal(HttpMethod.Post, handler.Request!.Method);
        Assert.Equal("https://api.resend.com/emails", handler.Request.RequestUri!.ToString());
        Assert.Equal("Bearer", handler.Request.Headers.Authorization!.Scheme);
        Assert.Equal("re_test_key", handler.Request.Headers.Authorization.Parameter);
        Assert.Contains("https://arena.etsu.edu/reset-password.html?token=" + token, handler.Body);
        Assert.DoesNotContain("arena.etsu.edu//reset", handler.Body); // trailing slash trimmed
        Assert.Contains("student@etsu.edu", handler.Body);
    }

    [Fact]
    public async Task Provider_failure_surfaces_as_an_exception()
    {
        var sender = Sender(Good(), new CaptureHandler(HttpStatusCode.InternalServerError));
        await Assert.ThrowsAsync<HttpRequestException>(() => sender.SendAsync("a@b.co", new string('b', 64), CancellationToken.None));
    }

    [Fact]
    public async Task Refuses_to_send_when_not_configured()
    {
        var handler = new CaptureHandler(HttpStatusCode.OK);
        var s = Good(); s["RESEND_API_KEY"] = null;
        await Assert.ThrowsAsync<InvalidOperationException>(() => Sender(s, handler).SendAsync("a@b.co", "t", CancellationToken.None));
        Assert.Null(handler.Request);
    }
}
