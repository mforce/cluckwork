using Cluckwork.Domain.Modules.Commerce.Contracts;

namespace Cluckwork.Application.Modules.Commerce.Contracts;

public interface ICatalogContract
{
    Task<IReadOnlyList<ProductDetails>> ListProductsAsync(bool includeInactive, CancellationToken ct);

    Task<Result<Guid>> CreateProductAsync(CreateProductCommand command, Guid accountId, CancellationToken ct);

    Task<Result> UpdateProductAsync(UpdateProductCommand command, CancellationToken ct);

    Task<Result> SetProductActiveAsync(Guid id, bool active, CancellationToken ct);

    Task<IReadOnlyList<EggUnitConversionDetails>> ListConversionsAsync(CancellationToken ct);

    Task<Result> UpdateConversionAsync(UpdateEggUnitConversionCommand command, CancellationToken ct);
}

public sealed record ProductDetails(
    Guid Id, string Name, ProductType ProductType, ProductUnit DefaultUnit, long? DefaultPriceMinorUnits,
    string CurrencyCode, int CurrencyMinorUnit, Guid? EggGradeId, string? Notes, bool Active, int Version);
