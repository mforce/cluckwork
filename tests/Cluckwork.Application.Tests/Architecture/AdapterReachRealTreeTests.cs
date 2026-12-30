using Cluckwork.Application.Tests.TenantBypass;
using Xunit.Abstractions;

namespace Cluckwork.Application.Tests.Architecture;

public sealed class AdapterReachRealTreeTests(ITestOutputHelper output)
{
    internal static readonly Lazy<AdapterReachReport> Report = new(() => AdapterReachScanner.Scan(
        Path.Combine(GuardScanner.FindRepoRoot(AppContext.BaseDirectory)
            ?? throw new InvalidOperationException("repo root not found"), "src"),
        RealModuleLedger.Value));

    [Fact]
    public void RealSourceTree_EveryAdapterReachIsDeclared()
    {
        var report = Report.Value;
        output.WriteLine($"Walked {report.WalkedAdapterCount} adapters; {report.LiveReach.Select(r => r.Symbol).Distinct().Count()} non-empty adapter rows.");
        output.WriteLine($"Top-level Program adapters: {report.TopLevelProgramAdapterCount}.");
        var failures = AdapterReachScanner.Evaluate(report);
        Assert.True(failures.Count == 0, "adapter reach guard failed:\n" + string.Join("\n", failures));
    }

    [Fact]
    public void RealSourceTree_WalksAtLeastFortyAdapters()
    {
        var report = Report.Value;
        Assert.Equal(40, report.ExpectedAdapterCountFloor);
        Assert.True(report.WalkedAdapterCount >= 40, $"walked {report.WalkedAdapterCount} adapters, expected at least 40");
    }
}
