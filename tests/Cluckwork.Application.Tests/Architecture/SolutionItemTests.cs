using System.Xml.Linq;
using Cluckwork.Application.Tests.Documentation;

namespace Cluckwork.Application.Tests.Architecture;

// #1654 — moved from Api.IntegrationTests so Cluckwork.slnx item existence
// (which includes ~300 web/, docs/, deploy/, and .github/ files) runs on every
// PR even when integration-tests skips.
public sealed class SolutionItemTests
{
    [Fact]
    public void EveryListedSolutionItem_Exists()
    {
        var root = TenancyDocsFreshnessTests.RepoRoot();
        var items = XDocument.Load(Path.Combine(root, "Cluckwork.slnx"))
            .Descendants("File")
            .Select(item => item.Attribute("Path")?.Value
                ?? throw new InvalidDataException("A solution item has no Path attribute."))
            .ToArray();

        Assert.NotEmpty(items);
        Assert.All(items, path =>
            Assert.True(File.Exists(Path.Combine(root, path.Replace('\\', '/'))),
                $"Missing solution item: {path}"));
    }
}
