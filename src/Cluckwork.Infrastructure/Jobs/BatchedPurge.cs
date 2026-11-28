namespace Cluckwork.Infrastructure.Jobs;

// The drain the purge sweeps share: one batch at a time until a batch comes
// back short, at most maxBatches per run, so one poll never takes a large
// backlog in a single statement. Capped is true when every batch was full, so
// rows remain for the next poll.
internal static class BatchedPurge
{
    internal static async Task<(int Total, bool Capped)> DrainAsync(
        Func<CancellationToken, Task<int>> deleteBatch, int batchSize, int maxBatches, CancellationToken ct)
    {
        var total = 0;
        for (var batch = 0; batch < maxBatches; batch++)
        {
            var deleted = await deleteBatch(ct);
            total += deleted;
            if (deleted < batchSize) return (total, false);
        }
        return (total, true);
    }
}
