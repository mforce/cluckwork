using Cluckwork.Infrastructure.Jobs;

namespace Cluckwork.Api.Hosting;

internal static class CluckworkJobServiceCollectionExtensions
{
    public static IServiceCollection AddCluckworkJobs(
        this IServiceCollection services)
    {
        services.AddSingleton<DurableJobWorkerHeartbeat>();
        services.AddSingleton<DailyEntryLockSweep>();
        services.AddSingleton<IRecurringSweep>(sp => sp.GetRequiredService<DailyEntryLockSweep>());
        services.AddSingleton<RefreshTokenPurgeSweep>();
        services.AddSingleton<IRecurringSweep>(sp => sp.GetRequiredService<RefreshTokenPurgeSweep>());
        services.AddSingleton<IdempotencyRecordPurgeSweep>();
        services.AddSingleton<IRecurringSweep>(sp => sp.GetRequiredService<IdempotencyRecordPurgeSweep>());
        services.AddSingleton<OAuthPurgeSweep>();
        services.AddSingleton<IRecurringSweep>(sp => sp.GetRequiredService<OAuthPurgeSweep>());
        services.AddSingleton<PasskeyCeremonyPurgeSweep>();
        services.AddSingleton<IRecurringSweep>(sp => sp.GetRequiredService<PasskeyCeremonyPurgeSweep>());
        // #271 — the single-runner gate the worker acquires before polling.
        services.AddSingleton<ILeaderLease>(sp => new PostgresLeaderLease(
            sp.GetRequiredService<LeaderLeaseConnectionString>().Value,
            sp.GetRequiredService<ILogger<PostgresLeaderLease>>()));
        services.AddHostedService<DurableJobWorker>();
        return services;
    }
}
