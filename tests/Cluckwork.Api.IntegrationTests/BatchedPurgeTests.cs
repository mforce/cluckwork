using Cluckwork.Infrastructure.Jobs;

namespace Cluckwork.Api.IntegrationTests;

// The drain the purge sweeps share: it stops at the first short batch, and
// at the cap it reports that rows remain.
public sealed class BatchedPurgeTests
{
    [Theory]
    [InlineData(new[] { 3 }, 3, false)]
    [InlineData(new[] { 5, 5, 2 }, 12, false)]
    [InlineData(new[] { 5, 5, 5, 0 }, 15, false)]
    [InlineData(new[] { 5, 5, 5, 5 }, 20, true)]
    public async Task TheDrain_StopsAtAShortBatch_OrAtTheCap(int[] batches, int total, bool capped)
    {
        var calls = 0;
        var outcome = await BatchedPurge.DrainAsync(_ => Task.FromResult(batches[calls++]), batchSize: 5, maxBatches: 4, CancellationToken.None);

        Assert.Equal((total, capped), outcome);
        Assert.Equal(batches.Length, calls);
    }
}
