namespace ScholarArena.Helpers;

// little helpers the views share
public static class Ui
{
    // badge tier changes every 10 levels, max 50
    public static string LevelBadge(int level)
    {
        var n = Math.Clamp(level, 1, 50);
        var tier = n <= 10 ? "bronze" : n <= 20 ? "silver" : n <= 30 ? "gold" : n <= 40 ? "royal" : "legendary";
        return $"/img/levels/level-{n:00}-{tier}.png";
    }

    public static string Initials(string? name)
    {
        var parts = (name ?? "").Split(' ', StringSplitOptions.RemoveEmptyEntries).Take(2);
        var s = string.Concat(parts.Select(p => char.ToUpper(p[0])));
        return s.Length > 0 ? s : "S";
    }

    public static string FormatDate(string? iso) =>
        DateTime.TryParse(iso, out var d) ? d.ToString("MMM d") : "";

    public static string FormatTime(string? hhmm) =>
        TimeOnly.TryParse(hhmm, out var t) ? t.ToString("h:mm tt") : "";
}
