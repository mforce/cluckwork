using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Commerce.Contracts;
using Cluckwork.Application.Modules.EggOperations.Contracts;
using Cluckwork.Application.Modules.Farm.Contracts;
using Cluckwork.Application.Modules.Finance.Contracts;
using Cluckwork.Application.Modules.FlockManagement.Contracts;
using Cluckwork.Application.Modules.GeneralInventory.Contracts;
using Cluckwork.Infrastructure.Jobs;
using Cluckwork.Infrastructure.Modules.Access.Identity;
using Cluckwork.Infrastructure.Modules.Commerce.Repositories;
using Cluckwork.Infrastructure.Modules.EggOperations.Repositories;
using Cluckwork.Infrastructure.Modules.Farm.Repositories;
using Cluckwork.Infrastructure.Modules.Finance.Repositories;
using Cluckwork.Infrastructure.Modules.FlockManagement.Repositories;
using Cluckwork.Infrastructure.Modules.GeneralInventory.Repositories;
using Cluckwork.Infrastructure.Persistence;
using Cluckwork.Infrastructure.Persistence.Interceptors;
using Cluckwork.Infrastructure.Providers;
using Cluckwork.Infrastructure.Providers.Postgres;
using Cluckwork.Infrastructure.Time;
using Microsoft.EntityFrameworkCore;

namespace Cluckwork.Api.Hosting;

internal static class CluckworkPersistenceServiceCollectionExtensions
{
    public static CluckworkPersistenceRegistration AddCluckworkPersistence(
        this IServiceCollection services,
        IConfiguration configuration,
        IHostEnvironment environment)
    {
        services.AddScoped<TenantContext>();
        services.AddScoped<FlockScope>();

        var dbProvider = configuration["Database:Provider"] ?? "Postgres";
        var rawConnectionString = configuration.GetConnectionString("Default")
            ?? throw new InvalidOperationException(
                "Connection string 'Default' is not configured.");

        // #269 — bound synchronously here (mirrors RateLimitingOptions in
        // CluckworkRateLimitingServiceCollectionExtensions) rather than via
        // IOptions<T>: the resolved value is needed immediately below, inside
        // the AddDbContext configuration delegate.
        var resilience = configuration
            .GetSection(DatabaseResilienceOptions.SectionName)
            .Get<DatabaseResilienceOptions>() ?? new DatabaseResilienceOptions();
        resilience.Validate();

        // Normalize and validate once at startup, not in the per-scope callback.
        var connectionStringWarnings = new List<string>();
        var connectionString = PostgresConnectionString.NormalizeAndValidate(
            rawConnectionString,
            isProduction: environment.IsProduction(),
            allowInsecureConnection:
                configuration.GetValue<bool>("Database:AllowInsecureConnection"),
            onWarning: connectionStringWarnings.Add);

        // #271/#556 — the leader lease opens its own dedicated, non-pooled connection.
        // When ConnectionStrings:LeaderLease is configured, it uses that endpoint
        // (intended for a session-pinned connection bypassing a transaction pooler);
        // otherwise it shares the normalised Default string.
        var rawLeaseConnectionString = configuration.GetConnectionString("LeaderLease");
        var leaseConnectionString = !string.IsNullOrWhiteSpace(rawLeaseConnectionString)
            ? PostgresConnectionString.NormalizeAndValidate(
                rawLeaseConnectionString,
                isProduction: environment.IsProduction(),
                allowInsecureConnection:
                    configuration.GetValue<bool>("Database:AllowInsecureConnection"),
                onWarning: connectionStringWarnings.Add)
            : connectionString;
        services.AddSingleton(new LeaderLeaseConnectionString(leaseConnectionString));

        services.AddScoped<TenantStampInterceptor>();
        services.AddDbContext<AppDbContext>((sp, options) =>
        {
            options.AddInterceptors(sp.GetRequiredService<TenantStampInterceptor>());
            IDbProviderConfigurator configurator = dbProvider switch
            {
                "Postgres" => new PostgresDbContextConfigurator(),
                _ => throw new NotSupportedException(
                    $"Unsupported database provider: {dbProvider}")
            };
            configurator.Configure(options, connectionString, resilience);
        });

        // Farm-local boundaries require IANA tzdata/ICU. Validate the image
        // canary before the host builds. #283 — the second half of this guard
        // (a configured Seed:TimeZoneId provisioning zone) is retired along
        // with the runtime seeder it fed: the default account is now a fixed
        // "UTC" migration literal (baked via raw migrationBuilder.Sql with
        // WHERE NOT EXISTS guards), and a real farm sets its own IANA zone via
        // Settings after first login (Account.UpdateSettings) — no boot-time
        // config value to validate.
        TimeZoneAvailability.EnsureResolvable(
            TimeZoneAvailability.CanaryZoneId,
            "Startup time-zone smoke check");

        // Explicit-command seeders (demo/simulation) share the same
        // persistence graph as the serving process.
        if (!environment.IsProduction())
        {
            services.AddScoped<IAccessSeedLookup, AccessSeedLookup>();
            services.AddScoped<IAccessFixture, AccessFixture>();
            services.AddScoped<ICommerceFixture, CommerceFixture>();
            services.AddScoped<IEggOperationsFixture, EggOperationsFixture>();
            services.AddScoped<IFarmFixture, FarmFixture>();
            services.AddScoped<IFinanceFixture, FinanceFixture>();
            services.AddScoped<IFlockFixture, FlockFixture>();
            services.AddScoped<IInventoryFixture, InventoryFixture>();
            services.AddScoped<DemoSalesSeed>();
            services.AddScoped<DemoEggHistorySeed>();
            services.AddScoped<DemoDataSeeder>();
        }

        services.Configure<SimulationOptions>(
            configuration.GetSection(SimulationOptions.SectionName));
        if (!environment.IsProduction())
        {
            services.AddScoped<SimulationSalesSeed>();
            services.AddScoped<SimulationEggHistorySeed>();
            services.AddScoped<SimulationDataSeeder>();
        }

        return new CluckworkPersistenceRegistration(connectionStringWarnings);
    }
}

internal sealed record CluckworkPersistenceRegistration(
    IReadOnlyList<string> ConnectionStringWarnings);
