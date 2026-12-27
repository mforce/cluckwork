using System.Text.RegularExpressions;
using Cluckwork.Application.Tests.Documentation;

namespace Cluckwork.Application.Tests.Architecture;

// #1623: every `target:` link in product-model/**/*.md names a repository file.
// The model maps product behaviour to code; a moved file leaves a silent broken
// pointer, so the walk fails when any target does not exist on disk. Links live
// in the YAML front matter as unquoted `target: path` lines; any other
// front-matter line naming `target:` is reported as unparsed rather than skipped.
public sealed partial class ProductModelTargetLinksTests
{
    // 433 target links across 424 tracked product-model markdown files on 2026-12-27.
    private const int TargetFloor = 400;

    [GeneratedRegex(@"(?<![A-Za-z0-9_-])[""']?target[""']?\s*:")]
    private static partial Regex TargetKey();

    [GeneratedRegex(@"^\s*(?:-\s*)?target:\s*(?<target>\S.*?)\s*$")]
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
            var lines = File.ReadAllLines(Path.Combine(root, file));
            if (lines.Length == 0 || lines[0].Trim() != "---") continue;
            var end = Array.FindIndex(lines, 1, line => line.Trim() == "---");
            if (end < 0)
            {
                offenders.Add($"{file}: unclosed front matter");
                continue;
            }
            for (var index = 1; index < end; index++)
            {
                var line = lines[index];
                if (!TargetKey().IsMatch(line)) continue;
                var match = TargetLine().Match(line);
                if (!match.Success)
                {
                    offenders.Add($"{file}:{index + 1}: unparsed target line: {line.Trim()}");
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
                    offenders.Add($"{file}:{index + 1}: {raw}");
            }
        }
        Assert.True(targets >= TargetFloor,
            $"the walk found {targets} target links, below its floor of {TargetFloor}");
        Assert.True(offenders.Count == 0,
            "product-model target links do not resolve to a repository file:\n  " + string.Join("\n  ", offenders));
    }
}
