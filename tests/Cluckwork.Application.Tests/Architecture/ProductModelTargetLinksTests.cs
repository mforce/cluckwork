using System.Text.RegularExpressions;
using Cluckwork.Application.Tests.Documentation;

namespace Cluckwork.Application.Tests.Architecture;

// #1623: every `target:` link in product-model/**/*.md names a repository file.
// The model maps product behaviour to code; a moved file leaves a silent broken
// pointer, so the walk fails when any target does not exist on disk.
public sealed partial class ProductModelTargetLinksTests
{
    // 433 target links across 424 tracked product-model markdown files on 2026-12-27.
    private const int TargetFloor = 400;

    [GeneratedRegex(@"^\s*(?:-\s*)?target:", RegexOptions.Compiled)]
    private static partial Regex TargetKey();

    [GeneratedRegex(@"^\s*(?:-\s*)?target:\s*(?<target>\S.*?)\s*$", RegexOptions.Compiled)]
    private static partial Regex TargetLine();

    [Fact]
    public void EveryTargetLinkInProductModel_NamesAnExistingFile()
    {
        var root = TenancyDocsFreshnessTests.RepoRoot();
        var files = TenancyDocsFreshnessTests.TrackedFiles(root)
            .Where(path => path.StartsWith("product-model/", StringComparison.Ordinal)
                && path.EndsWith(".md", StringComparison.Ordinal))
            .ToList();
        var targets = 0;
        var offenders = new List<string>();
        foreach (var file in files)
        {
            var lineNumber = 0;
            foreach (var line in File.ReadLines(Path.Combine(root, file)))
            {
                lineNumber++;
                if (!TargetKey().IsMatch(line)) continue;
                var match = TargetLine().Match(line);
                if (!match.Success)
                {
                    offenders.Add($"{file}:{lineNumber}: unparsed target line: {line.Trim()}");
                    continue;
                }
                var raw = match.Groups["target"].Value;
                var hash = raw.IndexOf('#');
                var path = hash >= 0 ? raw[..hash] : raw;
                targets++;
                if (path.Length == 0
                    || Path.IsPathRooted(path)
                    || path.Split('/').Contains("..")
                    || !File.Exists(Path.Combine(root, path)))
                    offenders.Add($"{file}:{lineNumber}: {raw}");
            }
        }
        Assert.True(targets >= TargetFloor,
            $"the walk found {targets} target links, below its floor of {TargetFloor}");
        Assert.True(offenders.Count == 0,
            "product-model target links do not resolve to a repository file:\n  " + string.Join("\n  ", offenders));
    }
}
