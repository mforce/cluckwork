namespace Cluckwork.Application.Tests.Architecture;

public sealed class TableOwnerRealModelTests
{
    private static readonly Lazy<TableOwnerReport> Report = new(() =>
        TableOwnerScanner.Scan(CompatibilityExceptionScanner.RealModel.Value, RealModuleLedger.Value));

    [Fact]
    public void RealModel_EveryTableAndCrossOwnerForeignKeyIsLedgered()
    {
        var failures = TableOwnerScanner.Evaluate(Report.Value);

        Assert.True(failures.Count == 0, "table-owner guard failed:\n  " + string.Join("\n  ", failures));
    }

    [Fact]
    public void RealModel_WalksAtLeastThirtyDistinctTables()
    {
        var report = Report.Value;

        Assert.Equal(30, report.ExpectedTableCountFloor);
        Assert.True(report.WalkedTableCount >= 30, $"walked {report.WalkedTableCount} tables");
    }
}
