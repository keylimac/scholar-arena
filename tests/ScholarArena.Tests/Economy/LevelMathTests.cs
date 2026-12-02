using System.Text.Json;
using ScholarArena.Tests.TestSupport;

namespace ScholarArena.Tests.Economy;

/// <summary>
/// GameStore.XpToAdvance / Progress — the level curve is 100 + 50 × (level − 1) XP per level,
/// and must agree exactly with levels.json, which the badge art and the UI are built from.
/// </summary>
public class LevelMathTests
{
    private sealed record LevelRow(int level, string tier, string file, long totalXp);

    private static readonly Lazy<List<LevelRow>> Levels = new(() =>
        JsonSerializer.Deserialize<List<LevelRow>>(File.ReadAllText(RepoPaths.At("levels.json")))!);

    [Theory]
    [InlineData(1, 100L)]
    [InlineData(2, 150L)]
    [InlineData(3, 200L)]
    [InlineData(10, 550L)]
    [InlineData(50, 2550L)]
    public void Xp_to_advance_grows_by_50_per_level(int level, long expected)
    {
        Assert.Equal(expected, GameStore.XpToAdvance(level));
    }

    [Theory]
    [InlineData(0L, 1, 0L, 100L)]
    [InlineData(99L, 1, 99L, 100L)]
    [InlineData(100L, 2, 0L, 150L)]
    [InlineData(249L, 2, 149L, 150L)]
    [InlineData(250L, 3, 0L, 200L)]
    [InlineData(260L, 3, 10L, 200L)]
    [InlineData(1350L, 7, 0L, 400L)]
    public void Progress_splits_total_xp_into_level_and_progress(long xp, int level, long into, long need)
    {
        var p = GameStore.Progress(xp);
        Assert.Equal(level, p.Level);
        Assert.Equal(into, p.Into);
        Assert.Equal(need, p.Need);
    }

    [Fact]
    public void Levels_json_has_50_consecutive_levels_starting_at_zero_xp()
    {
        var rows = Levels.Value;
        Assert.Equal(50, rows.Count);
        Assert.Equal(Enumerable.Range(1, 50), rows.Select(r => r.level));
        Assert.Equal(0, rows[0].totalXp);
    }

    [Fact]
    public void Every_levels_json_threshold_matches_the_server_curve()
    {
        foreach (var row in Levels.Value)
        {
            var at = GameStore.Progress(row.totalXp);
            Assert.True(row.level == at.Level, $"{row.totalXp} XP should be level {row.level}, server says {at.Level}");
            Assert.Equal(0, at.Into);
            if (row.level > 1)
                Assert.Equal(row.level - 1, GameStore.Progress(row.totalXp - 1).Level);
        }
    }

    [Fact]
    public void Levels_json_tiers_and_badge_files_match_the_UI_bands()
    {
        foreach (var row in Levels.Value)
        {
            var tier = row.level <= 10 ? "bronze" : row.level <= 20 ? "silver" : row.level <= 30 ? "gold" : row.level <= 40 ? "royal" : "legendary";
            Assert.Equal(tier, row.tier);
            Assert.Equal($"level-{row.level:00}-{tier}.png", row.file);
            Assert.True(File.Exists(RepoPaths.WwwRoot("img", "levels", row.file)), "missing badge art " + row.file);
        }
    }

    [Fact]
    public void Progress_is_monotonic_and_into_never_reaches_need()
    {
        var lastLevel = 1;
        for (long xp = 0; xp <= 70_000; xp += 37)
        {
            var p = GameStore.Progress(xp);
            Assert.True(p.Level >= lastLevel);
            Assert.InRange(p.Into, 0, p.Need - 1);
            Assert.Equal(GameStore.XpToAdvance(p.Level), p.Need);
            lastLevel = p.Level;
        }
    }
}
