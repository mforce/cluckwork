using Cluckwork.Infrastructure.Jobs;

namespace Cluckwork.Api.Hosting;

internal static class CluckworkJobServiceCollectionExtensions
{
    public static IServiceCollection AddCluckworkJobs(
        this IServiceCollection services)
    {
        services.AddSingleton<DurableJobWorkerHeartbeat>();
        AddSweep<DailyEntryLockSweep>();
        AddSweep<RefreshTokenPurgeSweep>();
        AddSweep<IdempotencyRecordPurgeSweep>();
        AddSweep<OAuthPurgeSweep>();
        AddSweep<PasskeyCeremonyPurgeSweep>();
        // #271 — the single-runner gate the worker acquires before polling.
        services.AddSingleton<ILeaderLease>(sp => new PostgresLeaderLease(
            sp.GetRequiredService<LeaderLeaseConnectionString>().Value,
            sp.GetRequiredService<ILogger<PostgresLeaderLease>>()));
        services.AddHostedService<DurableJobWorker>();
        return services;

        void AddSweep<T>() where T : class, IRecurringSweep
        {
            services.AddSingleton<T>();
            services.AddSingleton<IRecurringSweep>(sp => sp.GetRequiredService<T>());
        }
    }
}
