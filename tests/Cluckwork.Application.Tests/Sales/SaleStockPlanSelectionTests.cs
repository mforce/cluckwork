using Cluckwork.Application.Modules.Commerce.Sales.ConfirmSale;
using Cluckwork.Application.Modules.EggOperations.Contracts;
using Cluckwork.Domain.Modules.Farm.Contracts;

namespace Cluckwork.Application.Tests.Sales;

public sealed class SaleStockPlanSelectionTests
{
    private readonly IReadOnlySet<Guid> assigned = new HashSet<Guid> { Guid.NewGuid() };
    private readonly SaleDemandLine[] demand = [new(Guid.NewGuid(), Guid.NewGuid(), 37)];

    private sealed class Reservation(IReadOnlyList<SaleDemandLine> demand, params SaleAllocationPlan[] plans) : IEggStockReservation
    {
        public List<IReadOnlySet<Guid>?> Filters { get; } = [];

        public SaleAllocationPlan Plan(IReadOnlyList<SaleDemandLine> lines, IReadOnlySet<Guid>? fromFlocks = null)
        {
            Assert.Same(demand, lines);
            Filters.Add(fromFlocks);
            return plans[Filters.Count - 1];
        }

        public Task DrawAsync(PlannedEggLotDraw draw, string referenceType, Guid referenceId, CancellationToken ct) =>
            throw new InvalidOperationException("Selection must not draw stock.");
    }

    [Theory]
    [InlineData(WorkerSaleAllocationPolicy.AssignedFlocksOnly)]
    [InlineData(WorkerSaleAllocationPolicy.AllFarmFlocks)]
    public void RestrictedWorkerUsesFirstCompletePlan(WorkerSaleAllocationPolicy policy)
    {
        var complete = SaleAllocationPlan.Complete([new(demand[0].LineId, Guid.NewGuid(), 37)]);
        var stock = new Reservation(demand, complete);
        var result = SaleStockPlanSelection.Select(stock, demand, assigned, policy);
        Assert.Same(complete, result.Value);
        Assert.Same(policy == WorkerSaleAllocationPolicy.AssignedFlocksOnly ? assigned : null, Assert.Single(stock.Filters));
    }

    [Fact]
    public void AssignedShortfallWithEnoughElsewhereRefusesTheFarmWidePlan()
    {
        var stock = new Reservation(demand, SaleAllocationPlan.Short(demand[0].EggGradeId, 37), SaleAllocationPlan.Complete([]));
        var result = SaleStockPlanSelection.Select(stock, demand, assigned, WorkerSaleAllocationPolicy.AssignedFlocksOnly);
        Assert.True(result.IsFailure);
        Assert.Equal("EggLot.AssignedFlocksInsufficientStock", result.Error.Code);
        Assert.DoesNotContain("37", result.Error.Description);
        Assert.DoesNotContain(demand[0].EggGradeId.ToString(), result.Error.Description);
        Assert.Equal([assigned, null], stock.Filters);
    }

    [Theory]
    [InlineData(WorkerSaleAllocationPolicy.AssignedFlocksOnly)]
    [InlineData(WorkerSaleAllocationPolicy.AllFarmFlocks)]
    public void RestrictedFarmWideShortfallHidesStockDetails(WorkerSaleAllocationPolicy policy)
    {
        var shortage = SaleAllocationPlan.Short(demand[0].EggGradeId, 37);
        var stock = new Reservation(demand, shortage, shortage);
        var result = SaleStockPlanSelection.Select(stock, demand, assigned, policy);
        Assert.True(result.IsFailure);
        Assert.Equal("EggLot.InsufficientStock", result.Error.Code);
        Assert.Equal("There is not enough stock available to confirm this sale.", result.Error.Description);
        IReadOnlySet<Guid>?[] expected = policy == WorkerSaleAllocationPolicy.AssignedFlocksOnly ? [assigned, null] : [null];
        Assert.Equal(expected, stock.Filters);
    }

    [Theory]
    [InlineData(WorkerSaleAllocationPolicy.AssignedFlocksOnly, true)]
    [InlineData(WorkerSaleAllocationPolicy.AssignedFlocksOnly, false)]
    [InlineData(WorkerSaleAllocationPolicy.AllFarmFlocks, true)]
    [InlineData(WorkerSaleAllocationPolicy.AllFarmFlocks, false)]
    public void UnrestrictedCallerReceivesFarmWidePlan(WorkerSaleAllocationPolicy policy, bool complete)
    {
        var plan = complete ? SaleAllocationPlan.Complete([]) : SaleAllocationPlan.Short(demand[0].EggGradeId, 37);
        var stock = new Reservation(demand, plan);
        var result = SaleStockPlanSelection.Select(stock, demand, null, policy);
        Assert.Same(plan, result.Value);
        Assert.Null(Assert.Single(stock.Filters));
        if (!complete)
        {
            var error = SaleStockPlanSelection.DetailedShortfall(result.Value, "Large");
            Assert.Equal("EggLot.InsufficientStock", error.Code);
            Assert.Contains("Large", error.Description);
            Assert.Contains("37", error.Description);
        }
    }
}
