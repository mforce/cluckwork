using Cluckwork.Application.Modules.Commerce.Contracts;
using Cluckwork.Domain.Common;
using Cluckwork.Domain.Modules.Commerce.Contracts;
using static Cluckwork.Infrastructure.Persistence.DemoDataSeeder;

namespace Cluckwork.Infrastructure.Persistence;

public sealed class DemoSalesSeed(ICatalogContract catalog, ICustomersContract customers, ISalesContract sales)
{
    internal async Task SeedAsync(Guid accountId, Guid actorId, DateOnly today,
        Dictionary<string, Guid> grades, Dictionary<string, Guid> products, CancellationToken ct)
    {
        // --- Customers.
        var mercado = Require(await customers.CreateCustomerAsync(new CreateCustomerCommand(
            "Mercado Central", "555-0100", "orders@mercadocentral.example", "12 Market Rd", "Pays cash"),
            accountId, ct));
        var kcc = Require(await customers.CreateCustomerAsync(new CreateCustomerCommand(
            "KCC Bakery", "555-0117", null, null, "Weekly standing order"), accountId, ct));
        Require(await customers.CreateCustomerAsync(new CreateCustomerCommand(
            "Hotel Paraíso", "555-0142"), accountId, ct));

        // --- Products: a retry reuses the ones a failed run created (#1075).
        foreach (var demo in DemoProducts.Where(d => !products.ContainsKey(d.Name)))
            products[demo.Name] = Require(await catalog.CreateProductAsync(new CreateProductCommand(
                demo.Name, "Egg", "Egg", demo.PriceMinorUnits, grades[demo.Grade], demo.Notes), accountId, ct));
        var largeEggs = products["Large Eggs"];
        var mediumEggs = products["Medium Eggs"];

        // --- Orders: one confirmed (exercises FIFO allocation), one open draft.
        var confirmed = Require(await sales.CreateSalesOrderAsync(new CreateSalesOrderCommand(
            mercado, today.AddDays(-1)), accountId, ct));
        Require(await sales.AddOrderItemAsync(new AddOrderItemCommand(
            confirmed, largeEggs, 360, null, null), accountId, ct));
        Require(await sales.AddOrderItemAsync(new AddOrderItemCommand(
            confirmed, mediumEggs, 180, null, null), accountId, ct));
        Check((await sales.ConfirmSaleAsync(new ConfirmSaleCommand(confirmed), accountId, actorId, ct))
            is { IsSuccess: true } ? Result.Success() : Result.Failure(Error.Domain("Demo.Confirm", "confirm failed")));

        var draft = Require(await sales.CreateSalesOrderAsync(new CreateSalesOrderCommand(
            kcc, today), accountId, ct));
        Require(await sales.AddOrderItemAsync(new AddOrderItemCommand(
            draft, largeEggs, 240, null, null), accountId, ct));
    }

    private sealed record DemoProduct(string Name, long PriceMinorUnits, string Grade, string? Notes);

    // Products (#99): sales sell products, not raw grades. Prices are per
    // individual egg (unit Egg → factor 1), preserving the old demo math. The
    // catalog is deliberately partial — Small has no product either, so the
    // Stock screen shows a realistic mix of sellable and unlisted grades.
    private static readonly DemoProduct[] DemoProducts =
    [
        new("Large Eggs", 45, "Large", null),
        new("Medium Eggs", 38, "Medium", null),
        // #396: the cracked counter now mints its own lot at submit, so the demo
        // carries a discounted product for it — otherwise the feature reads as
        // stock appearing that nothing can ever sell. Priced below Small.
        new("Cracked Eggs", 18, "Cracked", "Sold at a discount"),
    ];

    // Partial-seed cleanup keeps products, so a retry finds the ones a failed
    // run created (#1075). Reuse only an exact demo definition: the orders'
    // fixed quantities assume unit Egg, the demo's grade and a price. Names
    // compare case-insensitively, like the catalog's unique lower(Name) index.
    internal async Task<Result<Dictionary<string, Guid>>> MatchExistingProductsAsync(
        Dictionary<string, Guid> grades, CancellationToken ct)
    {
        var products = await catalog.ListProductsAsync(includeInactive: true, ct);
        var matched = new Dictionary<string, Guid>();
        foreach (var demo in DemoProducts)
        {
            var existing = products.FirstOrDefault(p => string.Equals(p.Name, demo.Name, StringComparison.OrdinalIgnoreCase));
            if (existing is null)
                continue;
            if (existing is not { ProductType: ProductType.Egg, DefaultUnit: ProductUnit.Egg, Active: true }
                || existing.DefaultPriceMinorUnits != demo.PriceMinorUnits
                || existing.EggGradeId != grades.GetValueOrDefault(demo.Grade))
                return Result.Failure<Dictionary<string, Guid>>(Error.Conflict("Demo.ProductMismatch",
                    $"Demo seed stopped before writing anything: this farm already has a product named " +
                    $"'{existing.Name}' that is not the demo's (an active Egg product sold per Egg, " +
                    $"mapped to the {demo.Grade} grade, priced at {demo.PriceMinorUnits} minor units). " +
                    "Rename that product, then re-run `seed --profile demo`."));
            matched[demo.Name] = existing.Id;
        }
        return matched;
    }
}
