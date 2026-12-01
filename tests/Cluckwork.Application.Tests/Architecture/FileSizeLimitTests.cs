using System.Text.RegularExpressions;
using Cluckwork.Application.Tests.Documentation;

namespace Cluckwork.Application.Tests.Architecture;

// A tracked source file under src/ or web/src/ holds at most MaxLines lines; test code (*.test.ts(x), *.spec.ts(x),
// web/src/test/ and every file under tests/) holds at most MaxTestLines. A file already over its limit is listed with a cap: its
// size when listed plus 10% (rounded to the nearest line, halves up), at least 50 lines. A listed file over its cap
// fails, and raising a cap needs a maintainer decision. Caps are not exact counts on purpose: in the 30 days before
// #1153, 69 of 147 merged commits under src/ and web/src/ grew a file that would have been listed, so an exact count
// would be re-pinned in about half of all PRs (#632's lesson about keys that move with ordinary edits). The headroom
// absorbs ordinary edits and still stops unbounded growth. An entry whose file is gone, excluded, or back within its
// limit fails until it is deleted.
public sealed partial class FileSizeLimitTests
{
    private const int MaxLines = 500;
    private const int MaxTestLines = 1500;

    // Fails a filter that silently drops a root, which would make the guard vacuously green; 1,665 files on 2026-11-29,
    // 1,194 of them outside tests/.
    private const int ScannedFileFloor = 1500;

    private static readonly string[] SourceRoots = ["src/", "tests/", "web/src/"];
    private static readonly string[] SourceExtensions = [".cs", ".ts", ".tsx", ".css"];

    private static readonly Dictionary<string, int> Legacy = new(StringComparer.Ordinal)
    {
    };

    private static readonly Dictionary<string, int> LegacyTests = new(StringComparer.Ordinal)
    {
        ["tests/Cluckwork.Api.IntegrationTests/ReportsTests.cs"] = 1878,
        ["tests/Cluckwork.Api.IntegrationTests/SchemaDocsTests.cs"] = 1872,
        ["tests/Cluckwork.Api.IntegrationTests/SimulationSeederTests.cs"] = 2065,
        ["tests/Cluckwork.Api.IntegrationTests/StepUpAuthTests.cs"] = 1759,
        ["tests/Cluckwork.Application.Tests/TenantBypass/GuardScanner.cs"] = 1671,
        ["web/src/api/client.test.ts"] = 2636,
        ["web/src/components/NamedEntityPicker.test.tsx"] = 1773,
        ["web/src/routes/AuditPage.test.tsx"] = 2105,
        ["web/src/routes/DailyEntryPage.test.tsx"] = 2105,
        ["web/src/routes/Dashboard.test.tsx"] = 2687,
        ["web/src/routes/ExpensesPage.test.tsx"] = 1978,
        ["web/src/routes/HistoryPage.test.tsx"] = 1751,
        ["web/src/routes/InventoryPage.test.tsx"] = 1916,
        ["web/src/routes/SettingsPage.test.tsx"] = 2044,
        ["web/src/routes/StockPage.test.tsx"] = 1929,
        ["web/src/routes/UsersPage.test.tsx"] = 4418,
        ["web/src/routes/sales/SalesPage.test.tsx"] = 5353,
    };

    [GeneratedRegex(@"^web/src/i18n/[a-z]{2}\.ts$")]
    private static partial Regex LocaleCatalog();

    [GeneratedRegex(@"(^|/)tests?/|\.(test|spec)\.tsx?$")]
    private static partial Regex TestFile();

    // Generated or data-shaped files that are long by nature: EF migrations with their Designer files and the model
    // snapshot, all in the one migrations tree, and the per-locale i18n catalogs. A folder named Migrations anywhere
    // else is not excluded.
    private static bool IsExcluded(string path) =>
        path.StartsWith("src/Cluckwork.Infrastructure/Persistence/Migrations/", StringComparison.Ordinal) || LocaleCatalog().IsMatch(path);

    [Theory]
    [InlineData("src/Cluckwork.Infrastructure/Persistence/Migrations/20250101000000_Init.cs", true)]
    [InlineData("src/Cluckwork.Infrastructure/Persistence/Migrations/AppDbContextModelSnapshot.cs", true)]
    [InlineData("web/src/i18n/en.ts", true)]
    [InlineData("tests/Cluckwork.Api.IntegrationTests/Migrations/BigMigrationTests.cs", false)]
    [InlineData("src/Cluckwork.Api/Migrations/Handler.cs", false)]
    public void OnlyTheMigrationsTreeAndTheLocaleCatalogs_AreExcluded(string path, bool excluded) =>
        Assert.Equal(excluded, IsExcluded(path));

    [Fact]
    public void EveryTrackedSourceFile_StaysWithinTheLineLimit()
    {
        var root = TenancyDocsFreshnessTests.RepoRoot();
        var counts = TenancyDocsFreshnessTests.TrackedFiles(root)
            .Where(p => SourceRoots.Any(r => p.StartsWith(r, StringComparison.Ordinal)))
            .Where(p => SourceExtensions.Any(e => p.EndsWith(e, StringComparison.Ordinal)))
            .Where(p => !IsExcluded(p))
            .ToDictionary(p => p, p => File.ReadAllLines(Path.Combine(root, p)).Length, StringComparer.Ordinal);

        Assert.True(counts.Count >= ScannedFileFloor,
            $"Scanned {counts.Count} source files, below the floor of {ScannedFileFloor}; a filter is excluding too much.");

        var failures = new List<string>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var (path, lines) in counts.OrderBy(c => c.Key, StringComparer.Ordinal))
        {
            var (max, legacy) = TestFile().IsMatch(path) ? (MaxTestLines, LegacyTests) : (MaxLines, Legacy);
            if (!legacy.TryGetValue(path, out var cap))
            {
                if (lines > max)
                    failures.Add($"{path}: {lines} lines, over the {max}-line limit. Split it.");
                continue;
            }
            seen.Add(path);
            if (lines <= max)
                failures.Add($"{path}: now {lines} lines, within the {max}-line limit. Delete its legacy entry.");
            else if (lines > cap)
                failures.Add($"{path}: {lines} lines, over its legacy cap of {cap}. Split it; raising a cap needs a maintainer decision.");
        }
        foreach (var path in Legacy.Keys.Concat(LegacyTests.Keys).Where(p => !seen.Contains(p)).Order(StringComparer.Ordinal))
            failures.Add($"{path}: listed as legacy but not a scanned file of its kind. Delete its entry.");

        Assert.True(failures.Count == 0, "File-size limit violations:\n  " + string.Join("\n  ", failures));
    }
}
