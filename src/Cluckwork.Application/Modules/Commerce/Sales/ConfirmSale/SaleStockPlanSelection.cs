using Cluckwork.Application.Modules.EggOperations.Contracts;
using Cluckwork.Domain.Modules.Farm.Contracts;

namespace Cluckwork.Application.Modules.Commerce.Sales.ConfirmSale;

public static class SaleStockPlanSelection
{
    // Only unrestricted callers receive an incomplete plan so the handler can look up the grade name asynchronously.
    public static Result<SaleAllocationPlan> Select(
        IEggStockReservation stock, IReadOnlyList<SaleDemandLine> demand,
        IReadOnlySet<Guid>? assignedFlocks, WorkerSaleAllocationPolicy policy)
    {
        if (assignedFlocks is null)
            return stock.Plan(demand);

        if (policy == WorkerSaleAllocationPolicy.AssignedFlocksOnly)
        {
            var assigned = stock.Plan(demand, assignedFlocks);
            if (assigned.IsComplete)
                return assigned;

            if (stock.Plan(demand).IsComplete)
                return Result.Failure<SaleAllocationPlan>(Error.Domain(
                    "EggLot.AssignedFlocksInsufficientStock",
                    "Your assigned flocks do not have enough stock for this sale. "
                    + "An owner can enable selling from other flocks in Farm settings."));
        }
        else
        {
            var farmWide = stock.Plan(demand);
            if (farmWide.IsComplete)
                return farmWide;
        }

        // A restricted worker may draw farm-wide under AllFarmFlocks but cannot see farm-wide shortages (#612).
        return Result.Failure<SaleAllocationPlan>(Error.Domain(
            "EggLot.InsufficientStock", "There is not enough stock available to confirm this sale."));
    }

    public static Error DetailedShortfall(SaleAllocationPlan plan, string gradeName) =>
        Error.Domain("EggLot.InsufficientStock",
            $"Insufficient stock for grade '{gradeName}': {plan.ShortRemaining} eggs unallocated.");
}
