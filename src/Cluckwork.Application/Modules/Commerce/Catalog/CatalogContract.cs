using Cluckwork.Application.Modules.Commerce.Catalog.CreateProduct;
using Cluckwork.Application.Modules.Commerce.Catalog.SetProductActive;
using Cluckwork.Application.Modules.Commerce.Catalog.UpdateEggUnitConversion;
using Cluckwork.Application.Modules.Commerce.Catalog.UpdateProduct;
using Cluckwork.Application.Modules.Commerce.Contracts;

namespace Cluckwork.Application.Modules.Commerce.Catalog;

public sealed class CatalogContract(
    IProductRepository products,
    IEggUnitConversionRepository conversions,
    CreateProductHandler createProduct,
    UpdateProductHandler updateProduct,
    SetProductActiveHandler setProductActive,
    UpdateEggUnitConversionHandler updateConversion) : ICatalogContract
{
    public async Task<IReadOnlyList<ProductDetails>> ListProductsAsync(bool includeInactive, CancellationToken ct)
    {
        var list = await products.ListAsync(includeInactive, ct);
        var grades = (await products.ListMappingsAsync(ct)).ToDictionary(m => m.ProductId, m => m.EggGradeId);
        return list.Select(p => new ProductDetails(
            p.Id, p.Name, p.ProductType, p.DefaultUnit, p.DefaultPriceMinorUnits, p.CurrencyCode,
            p.CurrencyMinorUnit, grades.GetValueOrDefault(p.Id), p.Notes, p.Active, p.Version)).ToList();
    }

    public Task<Result<Guid>> CreateProductAsync(CreateProductCommand command, Guid accountId, CancellationToken ct) =>
        createProduct.HandleAsync(command, accountId, ct);

    public Task<Result> UpdateProductAsync(UpdateProductCommand command, CancellationToken ct) =>
        updateProduct.HandleAsync(command, ct);

    public Task<Result> SetProductActiveAsync(Guid id, bool active, CancellationToken ct) =>
        setProductActive.HandleAsync(id, active, ct);

    public async Task<IReadOnlyList<EggUnitConversionDetails>> ListConversionsAsync(CancellationToken ct) =>
        (await conversions.ListAsync(ct)).Select(EggUnitConversionLookup.ToDetails).ToList();

    public Task<Result> UpdateConversionAsync(UpdateEggUnitConversionCommand command, CancellationToken ct) =>
        updateConversion.HandleAsync(command, ct);
}
