using System.Text.RegularExpressions;
using Cluckwork.Api.Hosting.Modules;
using Cluckwork.Api.Modules.Commerce;
using Cluckwork.Api.Modules.Farm;
using Cluckwork.Api.Modules.Finance;
using Cluckwork.Api.Modules.GeneralInventory;
using Cluckwork.Application.Modules.Farm.Accounts;
using Cluckwork.Domain.Common;
using Cluckwork.Domain.Modules.Commerce.Catalog;
using Cluckwork.Domain.Modules.Commerce.Sales;
using Cluckwork.Domain.Modules.EggOperations.Eggs;
using Cluckwork.Domain.Modules.Farm.Accounts;
using Cluckwork.Domain.Modules.Finance.Expenses;
using Cluckwork.Domain.Modules.GeneralInventory.Inventory;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Cluckwork.Api.IntegrationTests;

public sealed class CurrencyBoundRowSourceModelTests
{
    [Fact]
    public void OnlyOwningModulesRegisterCurrencySources()
    {
        var configuration = new ConfigurationBuilder().Build();
        Assert.Empty(Sources(new ServiceCollection().AddFarmModule(configuration)));

        (string Module, IServiceCollection Services)[] modules = [
            ("Commerce", new ServiceCollection().AddCommerceModule()),
            ("Finance", new ServiceCollection().AddFinanceModule()),
            ("GeneralInventory", new ServiceCollection().AddGeneralInventoryModule()),
        ];
        var ownedSources = new List<Type>();
        foreach (var (module, services) in modules)
        {
            foreach (var source in Sources(services))
            {
                Assert.StartsWith($"Cluckwork.Infrastructure.Modules.{module}.", source.Namespace);
                ownedSources.Add(source);
            }
        }

        var allSources = Sources(new ServiceCollection().AddCluckworkModules(configuration));
        Assert.Equal(ownedSources.OrderBy(t => t.FullName), allSources.OrderBy(t => t.FullName));

        static IEnumerable<Type> Sources(IServiceCollection services) =>
            services.Where(d => d.ServiceType == typeof(ICurrencyBoundRowSource))
                .Select(d => Assert.IsAssignableFrom<Type>(d.ImplementationType));
    }

    [Fact]
    public void RegisteredSourcesCoverTheCurrencyBearingTablesInProbeOrder()
    {
        var services = new ServiceCollection();
        services.AddCluckworkModules(new ConfigurationBuilder().Build());
        services.AddScoped<TenantContext>();
        services.AddScoped<FlockScope>();
        services.AddDbContext<AppDbContext>(options => options.UseNpgsql("Host=127.0.0.1;Port=1;Database=unused"));
        using var provider = services.BuildServiceProvider();
        using var scope = provider.CreateScope();
        var model = scope.ServiceProvider.GetRequiredService<AppDbContext>().Model;
        var sources = scope.ServiceProvider.GetServices<ICurrencyBoundRowSource>().OrderBy(s => s.ProbeOrder).ToArray();
        var candidates = CurrencyProperties(model).ToHashSet();
        var candidateCount = candidates.Select(p => p.Entity).Distinct().Count();

        // Farm settings describe the selected denomination. TotalEggs is a count.
        (Type Entity, string Property)[] exceptions = [
            (typeof(Account), nameof(Account.DefaultCurrencyCode)),
            (typeof(Account), nameof(Account.DefaultCurrencySymbol)),
            (typeof(Account), nameof(Account.DefaultCurrencyMinorUnit)),
            (typeof(DailyEntry), nameof(DailyEntry.TotalEggs)),
        ];
        foreach (var exception in exceptions)
            Assert.True(candidates.Remove(exception), $"Stale currency exception: {exception}");

        var entities = candidates.Select(p => p.Entity).ToHashSet();
        // A line is created by its order and cannot survive without it.
        var item = model.FindEntityType(typeof(SalesOrderItem))!;
        Assert.Contains(item.GetForeignKeys(), fk => fk.IsRequired && fk.PrincipalEntityType.ClrType == typeof(SalesOrder)
            && fk.Properties.Select(p => p.Name).SequenceEqual([nameof(SalesOrderItem.SalesOrderId)]));
        Assert.Contains(typeof(SalesOrder), entities);
        Assert.True(entities.Remove(typeof(SalesOrderItem)));

        Assert.True(candidateCount >= 10, $"Currency model walk found {candidateCount} candidate entities; expected at least 10.");

        var registered = sources.Select(s => s.EntityType).ToArray();
        Assert.Distinct(registered);
        Assert.Distinct(sources.Select(s => s.ProbeOrder));
        Assert.Equal(entities.OrderBy(t => t.FullName, StringComparer.Ordinal), registered.OrderBy(t => t.FullName, StringComparer.Ordinal));
        Type[] established = [typeof(SalesOrder), typeof(Payment), typeof(Expense), typeof(Product),
            typeof(InventoryLot), typeof(FeedUsage), typeof(InventoryItem)];
        Assert.Equal(established[..2], registered.Take(2));
        Assert.Equal(established, registered.Where(established.Contains));
    }

    private static IEnumerable<(Type Entity, string Property)> CurrencyProperties(IModel model)
    {
        foreach (var table in model.GetRelationalModel().Tables)
        foreach (var mapping in table.Columns.SelectMany(column => column.PropertyMappings))
        {
            var property = mapping.Property;
            var entity = property.DeclaringType.ContainingEntityType;
            if (entity.ClrType != typeof(Money) && !CurrencyName(property.Name) && !CurrencyName(mapping.Column.Name))
                continue;

            while (entity.FindOwnership() is { } fk && fk.PrincipalEntityType.GetTableName() == table.Name
                && fk.PrincipalEntityType.GetSchema() == table.Schema)
                entity = fk.PrincipalEntityType;

            yield return (entity.ClrType, property.Name);
        }
    }

    private static bool CurrencyName(string name)
    {
        var words = Regex.Replace(name, "(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])", " ");
        return Regex.IsMatch(words, @"(?:^|[^a-z0-9])(?:currency|amount|price|cost|sub[^a-z0-9]*total|total|minor[^a-z0-9]*units?)(?:$|[^a-z0-9])",
            RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    }
}
