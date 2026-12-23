using System.Diagnostics;
using Cluckwork.Application.Common;
using Cluckwork.Application.Modules.Commerce.Contracts;
using Cluckwork.Application.Modules.EggOperations.Contracts;
using Cluckwork.Application.Modules.Farm.Contracts;
using Cluckwork.Domain.Common;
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
    private static readonly Dictionary<string, (
        Action<IServiceProvider> Stage,
        Func<AppDbContext, Guid, Task> AssertStagedAsync)> Cases = new()
    {
        ["account"] = (
            services => services.GetRequiredService<IFarmProvisioning>()
                .StageAccount("Test Farm", "test-farm", "UTC", "USD", "en-US"),
            (db, id) => AssertStagedAsync<Account>(db, id, 1)),
        ["grades"] = (
            services => services.GetRequiredService<IEggGradeProvisioning>().StageDefaults(),
            (db, id) => AssertStagedAsync<EggGrade>(db, id, EggGrade.Defaults(id, SeedDefaults.FarmId).Count)),
        ["conversions"] = (
            services => services.GetRequiredService<IEggUnitConversionProvisioning>().StageDefaults(),
            (db, id) => AssertStagedAsync<EggUnitConversion>(db, id, EggUnitConversion.Defaults(id).Count)),
    };

    public static TheoryData<string> Ports => new(Cases.Keys);

    [Theory]
    [MemberData(nameof(Ports))]
    public async Task StageDefaults_AddsTheResolvedTenantsRowsToTheCallersContext_WithoutSaving(string port)
    {
        var accountId = Guid.NewGuid();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        scope.ServiceProvider.GetRequiredService<TenantContext>().Resolve(accountId);

        var (stage, assertStagedAsync) = Cases[port];
        await AmbientTransaction.RunAsync(db.Database, async (transaction, ct) =>
        {
            stage(scope.ServiceProvider);
            await assertStagedAsync(db, accountId);
            await transaction.RollbackAsync(ct);
            return 0;
        });
    }

    private static async Task AssertStagedAsync<TEntity>(AppDbContext db, Guid accountId, int expected)
        where TEntity : Entity<Guid>
    {
        var staged = db.ChangeTracker.Entries<TEntity>().Where(e => e.State == EntityState.Added).ToList();
        Assert.Equal(expected, staged.Count);
        Assert.All(staged, entry => Assert.Equal(accountId, entry.Entity.AccountId));
        Assert.Equal(0, await db.Set<TEntity>().IgnoreQueryFilters().CountAsync(e => e.AccountId == accountId));
    }

    [Theory]
    [MemberData(nameof(Ports))]
    public async Task StageDefaults_RefusesAnUnresolvedTenant(string port)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        await AmbientTransaction.RunAsync(db.Database, async (transaction, ct) =>
        {
            Assert.Throws<InvalidOperationException>(() => Cases[port].Stage(scope.ServiceProvider));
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

        Assert.Throws<InvalidOperationException>(() => Cases[port].Stage(scope.ServiceProvider));
        Assert.Empty(db.ChangeTracker.Entries());
    }

    [Fact]
    public async Task MatchOwner_RefusesAResolvedTenantBeforeQueryingUsers()
    {
        using var scope = factory.Services.CreateScope();
        var services = scope.ServiceProvider;
        var accountId = Guid.NewGuid();
        services.GetRequiredService<TenantContext>().Resolve(accountId);
        services.GetRequiredService<CurrentUserContext>().ResolveSystemActor(SystemActors.ProvisionAccount);

        await AssertMatchRefusedAsync(services, accountId);
        await AssertMatchRefusedAsync(services, Guid.NewGuid());
    }

    [Fact]
    public async Task MatchOwner_RequiresTheProvisioningSystemActor()
    {
        using var scope = factory.Services.CreateScope();
        var services = scope.ServiceProvider;
        var accountId = Guid.NewGuid();
        var actor = services.GetRequiredService<CurrentUserContext>();

        await AssertMatchRefusedAsync(services, accountId);
        actor.ResolveSystemActor(SystemActors.BootstrapAdmin);
        await AssertMatchRefusedAsync(services, accountId);
        actor.Resolve(Guid.NewGuid(), SystemActors.ProvisionAccount);
        await AssertMatchRefusedAsync(services, accountId);
    }

    private static Task AssertMatchRefusedAsync(IServiceProvider services, Guid accountId)
    {
        var owners = ActivatorUtilities.CreateInstance<InitialOwnerProvisioning>(services, new UnexpectedUserDirectory());
        return Assert.ThrowsAsync<InvalidOperationException>(() =>
            owners.MatchAsync(accountId, "owner@example.test", CancellationToken.None));
    }

    private sealed class UnexpectedUserDirectory : IAccountUserDirectory
    {
        public Task<ApplicationUser?> FindByAccountEmailAsync(
            Guid accountId, string email, CancellationToken ct = default) =>
            throw new UnreachableException();

        public Task<string?> FindNormalizedEmailByIdAsync(
            Guid accountId, Guid userId, CancellationToken ct = default) =>
            throw new UnreachableException();

        public Task<ApplicationUser?> FindSnapshotByAccountEmailAsync(
            Guid accountId, string normalizedEmail, CancellationToken ct = default) =>
            throw new UnreachableException();

        public Task<ApplicationUser?> FindSnapshotByIdAsync(
            Guid accountId, Guid userId, CancellationToken ct = default) =>
            throw new UnreachableException();

        public Task<IReadOnlyList<ApplicationUser>> FindByAccountRoleAsync(
            Guid accountId, string roleName, CancellationToken ct = default) =>
            throw new UnreachableException();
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
}
