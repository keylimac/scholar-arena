namespace ScholarArena.Tests.TestSupport;

/// <summary>Finds files in the repository regardless of where the test runner's working directory is.</summary>
public static class RepoPaths
{
    private static readonly Lazy<string> RootLazy = new(() =>
        FindUp(AppContext.BaseDirectory) ?? FindUp(Directory.GetCurrentDirectory()) ??
        throw new InvalidOperationException("Could not find the repo root (ScholarArena.csproj) above " + AppContext.BaseDirectory));

    private static string? FindUp(string start)
    {
        var dir = new DirectoryInfo(start);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "ScholarArena.csproj")))
            dir = dir.Parent;
        return dir?.FullName;
    }

    public static string Root => RootLazy.Value;
    public static string At(params string[] parts) => Path.Combine(new[] { Root }.Concat(parts).ToArray());
    public static string WwwRoot(params string[] parts) => Path.Combine(new[] { Root, "wwwroot" }.Concat(parts).ToArray());
}
