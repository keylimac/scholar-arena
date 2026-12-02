using System.Text.Json;
using ScholarArena.Tests.TestSupport;

namespace ScholarArena.Tests.Economy;

/// <summary>
/// The shop shows wwwroot/assets/characters/catalog.json, but the server charges from
/// GameStore.Catalog. If those drift apart, students see one price and pay another
/// (or can't buy a character at all). These tests keep them — and the art — in sync.
/// </summary>
public class CharacterCatalogTests
{
    private sealed record CatalogEntry(string id, string name, long price, bool? starter, string? tier);

    private static readonly Lazy<List<CatalogEntry>> Client = new(() =>
        JsonSerializer.Deserialize<List<CatalogEntry>>(File.ReadAllText(RepoPaths.WwwRoot("assets", "characters", "catalog.json")))!);

    [Fact]
    public void Client_and_server_list_the_same_characters()
    {
        Assert.Equal(GameStore.Catalog.Keys.OrderBy(k => k), Client.Value.Select(c => c.id).OrderBy(k => k));
    }

    [Fact]
    public void Catalog_ids_are_unique()
    {
        Assert.Equal(Client.Value.Count, Client.Value.Select(c => c.id).Distinct().Count());
    }

    [Fact]
    public void Client_prices_and_names_match_what_the_server_charges()
    {
        foreach (var c in Client.Value)
        {
            var server = GameStore.Catalog[c.id];
            Assert.True(server.Price == c.price, $"{c.id}: shop shows {c.price}, server charges {server.Price}");
            Assert.Equal(server.Name, c.name);
        }
    }

    [Fact]
    public void Exactly_one_free_starter_and_it_is_the_server_default()
    {
        var starters = Client.Value.Where(c => c.starter == true).ToList();
        var only = Assert.Single(starters);
        Assert.Equal(GameStore.Starter, only.id);
        Assert.Equal(0, only.price);
        Assert.All(Client.Value.Where(c => c.id != GameStore.Starter), c => Assert.True(c.price > 0, c.id + " must cost coins"));
    }

    [Fact]
    public void Every_character_has_portrait_and_preview_art()
    {
        foreach (var c in Client.Value)
        {
            Assert.True(File.Exists(RepoPaths.WwwRoot("assets", "characters", "portraits", c.id + ".png")), "missing portrait for " + c.id);
            Assert.True(File.Exists(RepoPaths.WwwRoot("assets", "characters", "previews", c.id + ".png")), "missing preview for " + c.id);
        }
    }

    [Fact]
    public void Tiers_are_from_the_known_set()
    {
        var known = new[] { "starter", "common", "uncommon", "rare", "legendary" };
        Assert.All(Client.Value, c => Assert.Contains(c.tier, known));
    }
}
