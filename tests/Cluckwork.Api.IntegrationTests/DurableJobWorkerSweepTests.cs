using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Infrastructure.Jobs;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;

namespace Cluckwork.Api.IntegrationTests;

public sealed class DurableJobWorkerSweepTests(NoHostWorkerFactory factory) : IClassFixture<NoHostWorkerFactory>
{
    [Fact]
    public void HostRegistersTheConcreteSingletonsInPollOrder()
    {
        var services = factory.Services;
        IRecurringSweep[] expected = [
            services.GetRequiredService<DailyEntryLockSweep>(),
            services.GetRequiredService<RefreshTokenPurgeSweep>(),
            services.GetRequiredService<IdempotencyRecordPurgeSweep>(),
            services.GetRequiredService<OAuthPurgeSweep>(),
            services.GetRequiredService<PasskeyCeremonyPurgeSweep>()
        ];
        Assert.Equal(expected, services.GetServices<IRecurringSweep>());
    }

    [Fact]
    public async Task PollRunsSweepsInOrderAndPropagatesCancellation()
    {
        using var cancellation = new CancellationTokenSource();
        List<(int, CancellationToken)> calls = [];
        using var worker = new DurableJobWorker(
            factory.Services.GetRequiredService<IServiceScopeFactory>(),
            NullLogger<DurableJobWorker>.Instance, new SignallingLease(LeaseStatus.Leader),
            sweeps: [
                new Sweep(ct => calls.Add((1, ct))),
                new Sweep(ct =>
                {
                    calls.Add((2, ct));
                    cancellation.Cancel();
                    ct.ThrowIfCancellationRequested();
                }),
                new Sweep(ct => calls.Add((3, ct)))
            ]);

        await Assert.ThrowsAnyAsync<OperationCanceledException>(
            () => worker.TryProcessPendingJobsAsync(cancellation.Token));
        Assert.Equal([(1, cancellation.Token), (2, cancellation.Token)], calls);
    }

    private sealed class Sweep(Action<CancellationToken> run) : IRecurringSweep
    {
        public Task RunAsync(CancellationToken ct)
        {
            run(ct);
            return Task.CompletedTask;
        }
    }
}
