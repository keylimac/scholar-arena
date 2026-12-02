namespace ScholarArena.Tests.Auth;

/// <summary>
/// UserStore.HashPassword / VerifyPassword — PBKDF2-SHA256, stored as "v1.iterations.salt.hash".
/// Each hash costs ~0.3 s (600k iterations), so hashes are computed once and shared.
/// </summary>
public class PasswordHashingTests
{
    private const string Password = "correct horse battery staple";
    private static readonly Lazy<string> Stored = new(() => UserStore.HashPassword(Password));
    private static readonly Lazy<string> SecondHashOfSamePassword = new(() => UserStore.HashPassword(Password));

    [Fact]
    public void Hash_uses_the_self_describing_v1_format()
    {
        var parts = Stored.Value.Split('.');
        Assert.Equal(4, parts.Length);
        Assert.Equal("v1", parts[0]);
        Assert.Equal("600000", parts[1]);
        Assert.Equal(16, Convert.FromBase64String(parts[2]).Length); // salt bytes
        Assert.Equal(32, Convert.FromBase64String(parts[3]).Length); // hash bytes
    }

    [Fact]
    public void Hash_never_contains_the_plain_password()
    {
        Assert.DoesNotContain(Password, Stored.Value);
    }

    [Fact]
    public void Correct_password_verifies()
    {
        Assert.True(UserStore.VerifyPassword(Password, Stored.Value));
    }

    [Theory]
    [InlineData("correct horse battery stapl")]
    [InlineData("Correct horse battery staple")]
    [InlineData("correct horse battery staple ")]
    [InlineData("")]
    public void Wrong_password_fails(string attempt)
    {
        Assert.False(UserStore.VerifyPassword(attempt, Stored.Value));
    }

    [Fact]
    public void Same_password_gets_a_different_salt_and_hash_each_time()
    {
        Assert.NotEqual(Stored.Value, SecondHashOfSamePassword.Value);
        Assert.NotEqual(Stored.Value.Split('.')[2], SecondHashOfSamePassword.Value.Split('.')[2]);
        Assert.True(UserStore.VerifyPassword(Password, SecondHashOfSamePassword.Value));
    }

    [Fact]
    public void Tampered_hash_fails()
    {
        var parts = Stored.Value.Split('.');
        var bytes = Convert.FromBase64String(parts[3]);
        bytes[0] ^= 0x01;
        var tampered = string.Join('.', parts[0], parts[1], parts[2], Convert.ToBase64String(bytes));
        Assert.False(UserStore.VerifyPassword(Password, tampered));
    }

    [Fact]
    public void Swapped_salt_fails()
    {
        var a = Stored.Value.Split('.');
        var b = SecondHashOfSamePassword.Value.Split('.');
        Assert.False(UserStore.VerifyPassword(Password, string.Join('.', a[0], a[1], b[2], a[3])));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("not-a-hash")]
    [InlineData("v1.600000.onlythree")]
    [InlineData("v2.600000.AAAAAAAAAAAAAAAAAAAAAA==.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")]
    [InlineData("v1.abc.AAAAAAAAAAAAAAAAAAAAAA==.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")]
    [InlineData("v1.9999.AAAAAAAAAAAAAAAAAAAAAA==.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")]      // too few iterations
    [InlineData("v1.1000001.AAAAAAAAAAAAAAAAAAAAAA==.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")]   // DoS guard
    [InlineData("v1.600000.!!!notbase64!!!.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")]
    [InlineData("v1.600000.AAAAAAAAAAAAAAAAAAAAAA==.%%%")]
    public void Malformed_stored_values_fail_closed_without_throwing(string? stored)
    {
        Assert.False(UserStore.VerifyPassword(Password, stored!));
    }

    [Theory]
    [InlineData(9_999)]      // too weak: a stolen weak hash must not be accepted
    [InlineData(1_000_001)]  // too slow: a crafted value must not tie up the server
    public void Correct_hashes_with_out_of_range_iteration_counts_are_still_rejected(int iterations)
    {
        var salt = new byte[16];
        var hash = System.Security.Cryptography.Rfc2898DeriveBytes.Pbkdf2(
            Password, salt, iterations, System.Security.Cryptography.HashAlgorithmName.SHA256, 32);
        var stored = $"v1.{iterations}.{Convert.ToBase64String(salt)}.{Convert.ToBase64String(hash)}";
        Assert.False(UserStore.VerifyPassword(Password, stored));
    }

    [Fact]
    public void Unicode_passwords_round_trip()
    {
        // Low iteration count is still accepted by Verify (>= 10k), which keeps this test fast
        // while proving non-ASCII input is handled consistently.
        var salt = new byte[16];
        var hash = System.Security.Cryptography.Rfc2898DeriveBytes.Pbkdf2(
            "pässwörd-日本語-🔒", salt, 10_000, System.Security.Cryptography.HashAlgorithmName.SHA256, 32);
        var stored = $"v1.10000.{Convert.ToBase64String(salt)}.{Convert.ToBase64String(hash)}";
        Assert.True(UserStore.VerifyPassword("pässwörd-日本語-🔒", stored));
        Assert.False(UserStore.VerifyPassword("passwörd-日本語-🔒", stored));
    }
}
