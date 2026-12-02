namespace ScholarArena.Tests.Economy;

/// <summary>The live-demo student: level 50, enough coins for the whole shop, a ledger that adds up.</summary>
public class DemoSeederTests
{
    private static readonly DateTime Now = new(2026, 12, 8, 12, 0, 0, DateTimeKind.Utc);

    [Fact]
    public void Demo_student_is_level_50()
    {
        var (profile, _) = DemoSeeder.Build(Now);
        Assert.Equal(50, profile.Level);
        Assert.Equal(DemoSeeder.Xp, profile.Xp);
        Assert.Equal(50, GameStore.Progress(profile.Xp).Level);
    }

    [Fact]
    public void Demo_student_can_afford_every_companion_in_the_shop()
    {
        var (profile, _) = DemoSeeder.Build(Now);
        var everything = GameStore.Catalog.Values.Sum(c => c.Price);
        Assert.True(profile.Coins >= everything, $"{profile.Coins} coins vs {everything} for the whole catalog");
    }

    [Fact]
    public void Demo_student_owns_only_the_starter_so_there_is_something_to_buy()
    {
        var (profile, _) = DemoSeeder.Build(Now);
        Assert.Equal(new[] { GameStore.Starter }, profile.Owned);
        Assert.Equal(GameStore.Starter, profile.Equipped);
    }

    [Fact]
    public void Ledger_adds_up_to_exactly_the_profile_totals()
    {
        var (profile, ledger) = DemoSeeder.Build(Now);
        Assert.Equal(profile.Xp, ledger.Sum(l => l.Xp));
        Assert.Equal(profile.Coins, ledger.Sum(l => l.Coins));
        Assert.All(ledger, l => Assert.True(l.Xp >= 0 && l.Coins >= 0));
    }

    [Fact]
    public void Ledger_rows_are_unique_per_type_and_reference_and_belong_to_the_demo_account()
    {
        var (_, ledger) = DemoSeeder.Build(Now);
        Assert.Equal(ledger.Count, ledger.Select(l => (l.Type, l.RefId)).Distinct().Count());
        Assert.All(ledger, l => Assert.Equal(DemoSeeder.Email, l.Email));
    }

    [Fact]
    public void Ledger_rows_use_the_real_reward_amounts()
    {
        var (_, ledger) = DemoSeeder.Build(Now);
        var assignment = ledger.First(l => l.Type == "assignment");
        Assert.Equal(50, assignment.Xp);
        Assert.Equal(25, assignment.Coins);
        Assert.Equal(Now.Date.ToString("yyyy-MM-dd"), ledger.OrderBy(l => l.At).Last().Day);
    }
}
