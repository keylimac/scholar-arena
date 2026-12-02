using System.Text.RegularExpressions;

namespace ScholarArena.Tests.Auth;

/// <summary>
/// The one-time recovery code is how Scholar Arena does "forgot password" — there are
/// no reset emails. The code is shown once at sign-up (and after every reset), only its
/// SHA-256 hash is stored, and typing it on Forgot password (or as the password on the
/// login page) gets a 15-minute reset token. These tests pin the pure logic in UserStore.
/// </summary>
public class RecoveryCodeTests
{
    private static readonly Regex Shape = new(@"^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$");
    private static User UserWith(string? code) => new() { Email = "s@etsu.edu", RecoveryHash = code is null ? null : UserStore.HashRecovery(code) };

    // ── generation ──

    [Fact]
    public void New_code_is_four_groups_of_four()
    {
        for (var i = 0; i < 200; i++)
            Assert.Matches(Shape, UserStore.NewRecoveryCode());
    }

    [Fact]
    public void New_code_never_uses_characters_that_are_easy_to_misread()
    {
        var all = string.Concat(Enumerable.Range(0, 500).Select(_ => UserStore.NewRecoveryCode()));
        foreach (var bad in "01OILU")
            Assert.DoesNotContain(bad, all);
    }

    [Fact]
    public void New_codes_are_random()
    {
        var codes = Enumerable.Range(0, 1000).Select(_ => UserStore.NewRecoveryCode()).ToHashSet();
        Assert.Equal(1000, codes.Count);
    }

    // ── normalisation: case, dashes and spaces don't matter ──

    [Theory]
    [InlineData("K7QM-2XTP-W9NA-4RDE", "K7QM2XTPW9NA4RDE")]
    [InlineData("k7qm-2xtp-w9na-4rde", "K7QM2XTPW9NA4RDE")]
    [InlineData(" K7QM 2XTP W9NA 4RDE ", "K7QM2XTPW9NA4RDE")]
    [InlineData("K7QM2XTPW9NA4RDE", "K7QM2XTPW9NA4RDE")]
    [InlineData("", "")]
    [InlineData(null, "")]
    public void Normalize_strips_separators_and_uppercases(string? input, string expected) =>
        Assert.Equal(expected, UserStore.NormalizeCode(input));

    [Fact]
    public void Hash_is_the_same_however_the_code_is_typed()
    {
        var h = UserStore.HashRecovery("K7QM-2XTP-W9NA-4RDE");
        Assert.Equal(h, UserStore.HashRecovery("k7qm2xtpw9na4rde"));
        Assert.Equal(h, UserStore.HashRecovery("k7qm 2xtp w9na 4rde"));
    }

    [Fact]
    public void Hash_is_sha256_hex_and_does_not_contain_the_code()
    {
        var code = "K7QM-2XTP-W9NA-4RDE";
        var h = UserStore.HashRecovery(code);
        Assert.Matches("^[0-9A-F]{64}$", h);
        Assert.DoesNotContain("K7QM", h);
    }

    // ── matching ──

    [Theory]
    [InlineData("K7QM-2XTP-W9NA-4RDE")]
    [InlineData("k7qm-2xtp-w9na-4rde")]
    [InlineData("K7QM2XTPW9NA4RDE")]
    [InlineData("  k7qm 2xtp w9na 4rde ")]
    public void The_right_code_matches_in_any_format(string typed) =>
        Assert.True(UserStore.CodeMatches(UserWith("K7QM-2XTP-W9NA-4RDE"), typed));

    [Theory]
    [InlineData("K7QM-2XTP-W9NA-4RDF")]  // one character off
    [InlineData("K7QM-2XTP-W9NA")]       // too short
    [InlineData("K7QM-2XTP-W9NA-4RDE-X")] // too long
    [InlineData("")]
    [InlineData(null)]
    public void A_wrong_short_long_or_missing_code_does_not_match(string? typed) =>
        Assert.False(UserStore.CodeMatches(UserWith("K7QM-2XTP-W9NA-4RDE"), typed));

    [Fact]
    public void Accounts_without_a_code_never_match()
    {
        Assert.False(UserStore.CodeMatches(UserWith(null), "K7QM-2XTP-W9NA-4RDE"));
        Assert.False(UserStore.CodeMatches(new User { RecoveryHash = "" }, "K7QM-2XTP-W9NA-4RDE"));
    }

    [Fact]
    public void A_regular_password_is_not_mistaken_for_a_code()
    {
        // Login falls back to CodeMatches when the password is wrong, so a 16+ character
        // password must not accidentally count as the recovery code.
        var user = UserWith(UserStore.NewRecoveryCode());
        Assert.False(UserStore.CodeMatches(user, "correct-horse-battery"));
        Assert.False(UserStore.CodeMatches(user, "Password12345678"));
    }

    [Fact]
    public void Another_accounts_code_does_not_match()
    {
        var mine = UserWith(UserStore.NewRecoveryCode());
        Assert.False(UserStore.CodeMatches(mine, UserStore.NewRecoveryCode()));
    }
}
