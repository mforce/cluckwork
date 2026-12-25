using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using StackExchange.Redis;

namespace Cluckwork.Infrastructure.SharedState;

// #543, #1626 — registers the shared-state ports (IClaimOnceStore,
// IFixedWindowCounter, and on the Redis branch only, undecorated
// IAsyncLease). Blank connection string => in-process implementations for
// IClaimOnceStore and IFixedWindowCounter (Option B; IAsyncLease stays
// unregistered). A configured connection string => Redis primary wrapped in
// the resilient decorators (in-process fallback for the counter; fail-closed
// for claim-once) plus undecorated IAsyncLease, with
// AbortOnConnectFail=false so an UNREACHABLE Redis degrades at runtime rather
// than failing the boot. A MALFORMED connection string throws only when
// failOnMalformed is true (the serving process); a one-shot verb passes false
// and degrades to in-process with a stderr warning (same shape as
// AddCluckworkRateLimiting).
public static class SharedStateRegistration
{
    // #543 — the single source of the "malformed connection string" message
    // prefix. Both this class's throw and the serving boot guard
    // (CluckworkSharedStateServiceCollectionExtensions) build their message from
    // it, and ProcessRoleGuardTests pins a substring of it — so a reworded copy
    // in one place cannot silently desync from the guard test.
    public const string MalformedConnectionStringMessagePrefix =
        "SharedState:Redis:ConnectionString is set but not a valid StackExchange.Redis connection string";

    public static void AddCluckworkSharedState(
        this IServiceCollection services,
        string? connectionString,
        string keyNamespace,
        bool failOnMalformed)
    {
        if (string.IsNullOrWhiteSpace(connectionString))
        {
            RegisterInProcess(services);
            return;
        }

        if (!IsWellFormedConnectionString(connectionString))
        {
            HandleMalformed(services, failOnMalformed,
                "no endpoint (host:port) was found in the value", inner: null);
            return;
        }

        var parsed = ConfigurationOptions.Parse(connectionString);

        // Unreachable Redis must DEGRADE at runtime (the resilient decorators
        // fall back), never fail the boot — so do not abort the connect.
        parsed.AbortOnConnectFail = false;

        services.AddSingleton<IConnectionMultiplexer>(_ => ConnectionMultiplexer.Connect(parsed));

        // Grant replay: fail-closed decorator, NO in-process fallback.
        services.AddSingleton<IClaimOnceStore>(sp =>
            new ResilientClaimOnceStore(
                new RedisClaimOnceStore(sp.GetRequiredService<IConnectionMultiplexer>(), keyNamespace),
                sp.GetRequiredService<ILogger<ResilientClaimOnceStore>>()));

        // Auth limiter: fall-back decorator over an in-process fallback.
        services.AddSingleton<IFixedWindowCounter>(sp =>
            new ResilientFixedWindowCounter(
                new RedisFixedWindowCounter(sp.GetRequiredService<IConnectionMultiplexer>(), keyNamespace),
                new InProcessFixedWindowCounter(sp.GetRequiredService<TimeProvider>()),
                sp.GetRequiredService<ILogger<ResilientFixedWindowCounter>>()));

        // Password-verification gate (#1626): async Redis lease on the Redis
        // branch only; blank/malformed config leaves IAsyncLease unregistered
        // so the gate stays on its local Tier-1 semaphore.
        services.AddSingleton<IAsyncLease>(sp =>
            new RedisLease(sp.GetRequiredService<IConnectionMultiplexer>(), keyNamespace));
    }

    // #543 — the single definition of "well formed": parses, and names at least
    // one endpoint. Used by both the registration helper and the serving boot
    // guard (CluckworkSharedStateServiceCollectionExtensions) so they cannot
    // drift on what "malformed" means.
    public static bool IsWellFormedConnectionString(string connectionString)
    {
        try
        {
            return ConfigurationOptions.Parse(connectionString).EndPoints.Count > 0;
        }
        // Parse throws ArgumentException for most bad input, but also
        // UriFormatException (a FormatException) for e.g. a malformed tunnel URI
        // — catching only ArgumentException let that escape and crash a one-shot
        // verb (migrate/recover-admin) that should degrade to in-process (#347).
        catch (Exception ex) when (ex is ArgumentException or FormatException)
        {
            return false;
        }
    }

    private static void HandleMalformed(
        IServiceCollection services, bool failOnMalformed, string reason, Exception? inner)
    {
        if (failOnMalformed)
            throw new InvalidOperationException(
                $"{MalformedConnectionStringMessagePrefix}: {reason}. Fix the value, or leave "
                + "it blank to run single-instance on the in-process implementations.", inner);

        Console.Error.WriteLine(
            $"warning: SharedState Redis not configured for this command — {reason}");
        RegisterInProcess(services);
    }

    private static void RegisterInProcess(IServiceCollection services)
    {
        services.AddSingleton<IClaimOnceStore>(sp =>
            new InProcessClaimOnceStore(sp.GetRequiredService<TimeProvider>()));
        services.AddSingleton<IFixedWindowCounter>(sp =>
            new InProcessFixedWindowCounter(sp.GetRequiredService<TimeProvider>()));
    }
}
