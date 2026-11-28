using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Infrastructure.Jobs;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace Cluckwork.Api.IntegrationTests;

// Each purge sweep says so when it stops at its batch cap with rows left: one
// Information line naming the cap. The ports' sweeps get a purge that always
// fills a batch; the idempotency sweep, which deletes through the context,
// gets one row more than its cap can take.
public sealed class PurgeSweepCapTests(NoHostWorkerFactory factory) : IClassFixture<NoHostWorkerFactory>
{
    private const int BatchSize = 500;
    private const int MaxBatchesPerRun = 20;

    [Theory]
    [InlineData("RefreshToken")]
    [InlineData("PasskeyCeremony")]
    [InlineData("IdempotencyRecord")]
    public async Task ASweepThatHitsItsCap_LogsTheCap(string sweep)
    {
        var logged = sweep switch
        {
            "RefreshToken" => await LogsOf<RefreshTokenPurgeSweep>(logger => new RefreshTokenPurgeSweep(
                Ports(services => services.AddSingleton<IRefreshTokenPurge>(new FullPurge())), TimeProvider.System, logger).RunAsync),
            "PasskeyCeremony" => await LogsOf<PasskeyCeremonyPurgeSweep>(logger => new PasskeyCeremonyPurgeSweep(
                Ports(services => services.AddSingleton<IPasskeyCeremonyPurge>(new FullPurge())), TimeProvider.System, logger).RunAsync),
            "IdempotencyRecord" => await IdempotencyLogsAsync(),
            _ => throw new ArgumentOutOfRangeException(nameof(sweep)),
        };

        Assert.Contains(logged, e => e.Level == LogLevel.Information && e.Message.Contains($"{MaxBatchesPerRun}-batch cap", StringComparison.Ordinal));
    }

    private static IServiceScopeFactory Ports(Action<IServiceCollection> add)
    {
        var services = new ServiceCollection();
        add(services);
        return services.BuildServiceProvider().GetRequiredService<IServiceScopeFactory>();
    }

    private static async Task<List<(LogLevel Level, string Message)>> LogsOf<T>(Func<ILogger<T>, Func<CancellationToken, Task>> run)
    {
        var logger = new RecordingLogger<T>();
        await run(logger)(CancellationToken.None);
        return logger.Entries;
    }

    private async Task<List<(LogLevel Level, string Message)>> IdempotencyLogsAsync()
    {
        var old = DateTimeOffset.UtcNow - IdempotencyRecordPurgeSweep.PurgeRetention - TimeSpan.FromDays(1);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.IdempotencyRecords.AddRange(Enumerable.Range(0, BatchSize * MaxBatchesPerRun + 1).Select(_ => new IdempotencyRecord
            {
                Id = Guid.NewGuid(),
                AccountId = Guid.NewGuid(),
                EndpointHash = Hash(),
                IdempotencyKeyHash = Hash(),
                RequestHash = Hash(),
                Status = IdempotencyStatus.Completed,
                LeaseOwner = Guid.NewGuid(),
                LeaseExpiresAt = old.AddSeconds(30),
                StatusCode = 201,
                ContentType = "application/json",
                ResponseBody = "{}",
                CompletedAt = old,
                CreatedAt = old,
            }));
            await db.SaveChangesAsync();
        }

        var logged = await LogsOf<IdempotencyRecordPurgeSweep>(logger => new IdempotencyRecordPurgeSweep(
            factory.Services.GetRequiredService<IServiceScopeFactory>(), TimeProvider.System, logger).RunAsync);
        // The one row left goes on the next run, so the class's other tests see none.
        await factory.Services.GetRequiredService<IdempotencyRecordPurgeSweep>().RunAsync(CancellationToken.None);
        return logged;
    }

    private static string Hash() => Guid.NewGuid().ToString("N") + Guid.NewGuid().ToString("N");

    // A purge whose every batch is full, so the sweep runs to its cap.
    private sealed class FullPurge : IRefreshTokenPurge, IPasskeyCeremonyPurge
    {
        public Task<int> DeleteExpiredBatchAsync(DateTimeOffset cutoff, int batchSize, CancellationToken ct) => Task.FromResult(batchSize);
    }

    private sealed class RecordingLogger<T> : ILogger<T>
    {
        public List<(LogLevel Level, string Message)> Entries { get; } = [];

        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) =>
            Entries.Add((logLevel, formatter(state, exception)));
    }
}
