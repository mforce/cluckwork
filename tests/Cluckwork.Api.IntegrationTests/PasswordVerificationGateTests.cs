using Cluckwork.Infrastructure.Modules.Access.Identity;

namespace Cluckwork.Api.IntegrationTests;

// #1626: unit tests for PasswordVerificationGate's reference-counted per-key
// locking (zero cross-farm/cross-user collisions, strict same-key
// serialization, and complete entry cleanup on completion, fault, or cancel).
public sealed class PasswordVerificationGateTests
{
    [Fact]
    public async Task DifferentKeysAndFarms_NeverBlockEachOther()
    {
        var gate = new PasswordVerificationGate();
        var farmA = Guid.NewGuid();
        var farmB = Guid.NewGuid();
        var userId = Guid.NewGuid();
        const string sharedEmail = "SHARED@TEST.LOCAL";

        var holdEntered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var releaseHold = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);

        var held = gate.RunForEmailAsync(farmA, sharedEmail, async _ =>
        {
            holdEntered.TrySetResult();
            await releaseHold.Task;
            return "farmA";
        }, CancellationToken.None);

        await holdEntered.Task.WaitAsync(TimeSpan.FromSeconds(5));

        try
        {
            // Same email in a different farm runs concurrently without waiting.
            var sameEmailOtherFarm = await gate.RunForEmailAsync(
                farmB, sharedEmail, _ => Task.FromResult("farmB"), CancellationToken.None)
                .WaitAsync(TimeSpan.FromSeconds(5));
            Assert.Equal("farmB", sameEmailOtherFarm);

            // Different email in the same farm runs concurrently without waiting.
            var otherEmailSameFarm = await gate.RunForEmailAsync(
                farmA, "OTHER@TEST.LOCAL", _ => Task.FromResult("other"), CancellationToken.None)
                .WaitAsync(TimeSpan.FromSeconds(5));
            Assert.Equal("other", otherEmailSameFarm);

            // UserId key in the same farm uses a distinct discriminator namespace.
            var userIdKey = await gate.RunForUserIdAsync(
                farmA, userId, _ => Task.FromResult("uid"), CancellationToken.None)
                .WaitAsync(TimeSpan.FromSeconds(5));
            Assert.Equal("uid", userIdKey);
        }
        finally
        {
            releaseHold.TrySetResult();
        }

        Assert.Equal("farmA", await held);
        Assert.Equal(0, gate.ActiveKeyCount);
    }

    [Fact]
    public async Task SameKey_SerializesConcurrentCallers_AndCleansUpEntries()
    {
        var gate = new PasswordVerificationGate();
        var accountId = Guid.NewGuid();
        const string email = "USER@TEST.LOCAL";

        var active = 0;
        var maxActive = 0;
        var tasks = Enumerable.Range(0, 8).Select(_ =>
            gate.RunForEmailAsync(accountId, email, async _ =>
            {
                var current = Interlocked.Increment(ref active);
                while (true)
                {
                    var observed = Volatile.Read(ref maxActive);
                    if (current <= observed || Interlocked.CompareExchange(ref maxActive, current, observed) == observed)
                        break;
                }

                await Task.Delay(15);
                Interlocked.Decrement(ref active);
                return true;
            }, CancellationToken.None)).ToArray();

        var results = await Task.WhenAll(tasks);

        Assert.All(results, Assert.True);
        Assert.Equal(1, maxActive);
        Assert.Equal(0, gate.ActiveKeyCount);
    }

    [Fact]
    public async Task CancelledWaiter_CleansUpWithoutLeakingOrBreakingRemainingWaiters()
    {
        var gate = new PasswordVerificationGate();
        var accountId = Guid.NewGuid();
        const string email = "CANCEL@TEST.LOCAL";

        var holdEntered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var releaseHold = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);

        var holder = gate.RunForEmailAsync(accountId, email, async _ =>
        {
            holdEntered.TrySetResult();
            await releaseHold.Task;
            return "holder";
        }, CancellationToken.None);

        await holdEntered.Task.WaitAsync(TimeSpan.FromSeconds(5));

        using var cts = new CancellationTokenSource();
        var cancelledWaiter = gate.RunForEmailAsync(accountId, email, _ => Task.FromResult("cancelled"), cts.Token);
        var survivingWaiter = gate.RunForEmailAsync(accountId, email, _ => Task.FromResult("survivor"), CancellationToken.None);

        await cts.CancelAsync();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => cancelledWaiter.WaitAsync(TimeSpan.FromSeconds(5)));

        Assert.Equal(1, gate.ActiveKeyCount);

        releaseHold.TrySetResult();
        Assert.Equal("holder", await holder.WaitAsync(TimeSpan.FromSeconds(5)));
        Assert.Equal("survivor", await survivingWaiter.WaitAsync(TimeSpan.FromSeconds(5)));
        Assert.Equal(0, gate.ActiveKeyCount);
    }

    [Fact]
    public async Task FaultingAction_AndPreCancelledToken_LeaveZeroActiveKeys()
    {
        var gate = new PasswordVerificationGate();
        var accountId = Guid.NewGuid();

        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            gate.RunForEmailAsync<int>(accountId, "FAULT@TEST.LOCAL",
                _ => throw new InvalidOperationException("boom"), CancellationToken.None));
        Assert.Equal(0, gate.ActiveKeyCount);

        using var preCancelled = new CancellationTokenSource();
        await preCancelled.CancelAsync();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
            gate.RunForUserIdAsync(accountId, Guid.NewGuid(), _ => Task.FromResult(1), preCancelled.Token));
        Assert.Equal(0, gate.ActiveKeyCount);
    }
}
