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
        var firstStarted = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var finishFirst = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        List<(int, CancellationToken)> calls = [];
        using var worker = new DurableJobWorker(
            factory.Services.GetRequiredService<IServiceScopeFactory>(),
            NullLogger<DurableJobWorker>.Instance, new SignallingLease(LeaseStatus.Leader),
            sweeps: [
                new Sweep(ct =>
                {
                    calls.Add((1, ct));
                    firstStarted.SetResult();
                    return finishFirst.Task;
                }),
                new Sweep(async ct =>
                {
                    Assert.True(finishFirst.Task.IsCompletedSuccessfully);
                    calls.Add((2, ct));
                    cancellation.Cancel();
                    await Task.Yield();
                    ct.ThrowIfCancellationRequested();
                }),
                new Sweep(ct =>
                {
                    calls.Add((3, ct));
                    return Task.CompletedTask;
                })
            ]);

        var poll = worker.TryProcessPendingJobsAsync(cancellation.Token);
        await firstStarted.Task.WaitAsync(TimeSpan.FromSeconds(30));
        finishFirst.SetResult();

        var exception = await Assert.ThrowsAnyAsync<OperationCanceledException>(() => poll);
        Assert.Equal(cancellation.Token, exception.CancellationToken);
        Assert.Equal([(1, cancellation.Token), (2, cancellation.Token)], calls);
    }

    private sealed class Sweep(Func<CancellationToken, Task> run) : IRecurringSweep
    {
        public Task RunAsync(CancellationToken ct) => run(ct);
    }
}
