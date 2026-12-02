using System.Globalization;

namespace ScholarArena.Tests.Auth;

/// <summary>
/// UserStore.Normalize — the email is the account key across every collection, so
/// "Sam@X.com" and " sam@x.com " must always map to the same account.
/// </summary>
public class EmailNormalizationTests
{
    [Theory]
    [InlineData("student@etsu.edu", "student@etsu.edu")]
    [InlineData("Student@ETSU.edu", "student@etsu.edu")]
    [InlineData("  student@etsu.edu  ", "student@etsu.edu")]
    [InlineData("\tSTUDENT@ETSU.EDU\n", "student@etsu.edu")]
    [InlineData("", "")]
    public void Trims_and_lowercases(string input, string expected)
    {
        Assert.Equal(expected, UserStore.Normalize(input));
    }

    [Fact]
    public void Null_becomes_empty_instead_of_throwing()
    {
        Assert.Equal("", UserStore.Normalize(null!));
    }

    [Fact]
    public void Is_idempotent()
    {
        var once = UserStore.Normalize("  Mixed.Case+tag@Example.COM ");
        Assert.Equal(once, UserStore.Normalize(once));
    }

    [Fact]
    public void Ignores_the_server_culture()
    {
        // Under tr-TR, "I".ToLower() is a dotless "ı" — that would split one account into two.
        var previous = CultureInfo.CurrentCulture;
        try
        {
            CultureInfo.CurrentCulture = new CultureInfo("tr-TR");
            Assert.Equal("ivy@etsu.edu", UserStore.Normalize("IVY@ETSU.EDU"));
        }
        finally { CultureInfo.CurrentCulture = previous; }
    }
}
