using Cluckwork.Application.Common;
using Cluckwork.Application.Modules.Commerce.Contracts;
using Cluckwork.Application.Modules.EggOperations.Contracts;
using Cluckwork.Application.Modules.Farm.Contracts;
using Cluckwork.Domain.Modules.Commerce.Catalog;
using Cluckwork.Domain.Modules.EggOperations.Eggs;
using Cluckwork.Domain.Modules.Farm.Accounts;
using Cluckwork.Domain.Modules.Farm.Contracts;
using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Infrastructure.Modules.Access.Identity;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Cluckwork.Api.IntegrationTests;

public sealed class ProvisioningPortFactory : CluckworkWebApplicationFactory;

public sealed class ProvisioningPortTests(ProvisioningPortFactory factory) : IClassFixture<ProvisioningPortFactory>
{
    public static TheoryData<string> Ports => ["account", "grades", "conversions"];

    [Theory]
    [MemberData(nameof(Ports))]
    public async Task StageDefaults_AddsTheResolvedTenantsRowsToTheCallersContext_WithoutSaving(string port)
    {
        var accountId = Guid.NewGuid();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        scope.ServiceProvider.GetRequiredService<TenantContext>().Resolve(accountId);

        var (staged, stored) = await AmbientTransaction.RunAsync(db.Database, async (transaction, ct) =>
        {
            Stage(scope.ServiceProvider, port);
            // Read inside the same transaction: a save would show here.
            var result = (StagedAccountIds(db, port), await StoredCountAsync(db, port, accountId));
            await transaction.RollbackAsync(ct);
            return result;
        });

        Assert.Equal(DefaultCount(port, accountId), staged.Count);
        Assert.All(staged, id => Assert.Equal(accountId, id));
        Assert.Equal(0, stored);
    }

    [Theory]
    [MemberData(nameof(Ports))]
    public async Task StageDefaults_RefusesAnUnresolvedTenant(string port)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        await AmbientTransaction.RunAsync(db.Database, async (transaction, ct) =>
        {
            Assert.Throws<InvalidOperationException>(() => Stage(scope.ServiceProvider, port));
            await transaction.RollbackAsync(ct);
            return 0;
        });
        Assert.Empty(db.ChangeTracker.Entries());
    }

    [Theory]
    [MemberData(nameof(Ports))]
    public void StageDefaults_RefusesToRunOutsideATransaction(string port)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        scope.ServiceProvider.GetRequiredService<TenantContext>().Resolve(Guid.NewGuid());

        Assert.Throws<InvalidOperationException>(() => Stage(scope.ServiceProvider, port));
        Assert.Empty(db.ChangeTracker.Entries());
    }

    [Fact]
    public async Task CreateOwner_RefusesAnUnresolvedTenant()
    {
        using var scope = factory.Services.CreateScope();
        scope.ServiceProvider.GetRequiredService<CurrentUserContext>().ResolveSystemActor(SystemActors.ProvisionAccount);

        await AssertRefusedInTransactionAsync(scope.ServiceProvider);
    }

    [Fact]
    public async Task CreateOwner_RequiresATransaction()
    {
        using var scope = factory.Services.CreateScope();
        var services = scope.ServiceProvider;
        services.GetRequiredService<TenantContext>().Resolve(Guid.NewGuid());
        services.GetRequiredService<CurrentUserContext>().ResolveSystemActor(SystemActors.ProvisionAccount);

        await AssertRefusedBeforeAuditAsync(services);
    }

    [Fact]
    public async Task CreateOwner_RequiresTheProvisioningSystemActor()
    {
        using var scope = factory.Services.CreateScope();
        var services = scope.ServiceProvider;
        services.GetRequiredService<TenantContext>().Resolve(Guid.NewGuid());
        var actor = services.GetRequiredService<CurrentUserContext>();

        await AssertRefusedInTransactionAsync(services);
        actor.ResolveSystemActor(SystemActors.BootstrapAdmin);
        await AssertRefusedInTransactionAsync(services);
        actor.Resolve(Guid.NewGuid(), SystemActors.ProvisionAccount);
        await AssertRefusedInTransactionAsync(services);
    }

    private static Task AssertRefusedInTransactionAsync(IServiceProvider services) =>
        AmbientTransaction.RunAsync(services.GetRequiredService<AppDbContext>().Database, async (transaction, ct) =>
        {
            await AssertRefusedBeforeAuditAsync(services);
            await transaction.RollbackAsync(ct);
            return 0;
        });

    private static async Task AssertRefusedBeforeAuditAsync(IServiceProvider services)
    {
        var audit = new AuditProbe();
        var owners = ActivatorUtilities.CreateInstance<InitialOwnerProvisioning>(services, audit);

        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            owners.CreateAsync("test-farm", $"owner-{Guid.NewGuid():N}@example.test", CancellationToken.None));

        Assert.False(audit.Called);
        Assert.Empty(services.GetRequiredService<AppDbContext>().ChangeTracker.Entries());
    }

    // The real writer also rejects unresolved tenants, which would mask a missing check in Access.
    private sealed class AuditProbe : IAuditWriter
    {
        public bool Called { get; private set; }

        public Task WriteAsync(string action, string entityType, Guid entityId,
            string? reason = null, object? details = null, CancellationToken ct = default)
        {
            Called = true;
            throw new InvalidOperationException();
        }
    }

    private static void Stage(IServiceProvider services, string port)
    {
        if (port == "account")
            services.GetRequiredService<IFarmProvisioning>().StageAccount("Test Farm", "test-farm", "UTC", "USD", "en-US");
        else if (port == "grades")
            services.GetRequiredService<IEggGradeProvisioning>().StageDefaults();
        else
            services.GetRequiredService<IEggUnitConversionProvisioning>().StageDefaults();
    }

    private static List<Guid> StagedAccountIds(AppDbContext db, string port) => port switch
    {
        "account" => [.. db.ChangeTracker.Entries<Account>().Where(e => e.State == EntityState.Added).Select(e => e.Entity.AccountId)],
        "grades" => [.. db.ChangeTracker.Entries<EggGrade>().Where(e => e.State == EntityState.Added).Select(e => e.Entity.AccountId)],
        _ => [.. db.ChangeTracker.Entries<EggUnitConversion>().Where(e => e.State == EntityState.Added).Select(e => e.Entity.AccountId)],
    };

    private static int DefaultCount(string port, Guid accountId) => port switch
    {
        "account" => 1,
        "grades" => EggGrade.Defaults(accountId, SeedDefaults.FarmId).Count,
        _ => EggUnitConversion.Defaults(accountId).Count,
    };

    private static Task<int> StoredCountAsync(AppDbContext db, string port, Guid accountId) => port switch
    {
        "account" => db.Accounts.IgnoreQueryFilters().CountAsync(a => a.AccountId == accountId),
        "grades" => db.EggGrades.IgnoreQueryFilters().CountAsync(g => g.AccountId == accountId),
        _ => db.EggUnitConversions.IgnoreQueryFilters().CountAsync(c => c.AccountId == accountId),
    };
}
