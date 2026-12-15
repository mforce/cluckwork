using Cluckwork.Domain.Modules.Commerce.Contracts;

namespace Cluckwork.Application.Modules.Commerce.Contracts;

// #854: Commerce's packed-unit read port. Farm settings and personal preferences
// require an active conversion when the unit is selected.
public interface IEggUnitConversionLookup
{
    Task<EggUnitConversionDetails?> GetByUnitAsync(EggUnit unit, CancellationToken ct);
}

public sealed record EggUnitConversionDetails(Guid Id, EggUnit UnitCode, int EggsPerUnit, bool Active, int Version);
