using System.Security.Cryptography;
using System.Text;
using Cluckwork.Application.Common;
using Cluckwork.Infrastructure.Modules.Access.Identity;
using Cluckwork.Infrastructure.SharedState;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using StackExchange.Redis;

namespace Cluckwork.Api.IntegrationTests.SharedState;

// #1626: contract tests for PasswordVerificationGate's Redis SharedState tier:
// cross-instance serialization, cross-farm/cross-email isolation, SHA-256 key
// hashing (no PII), cancellation without releasing another instance's lease,
// acquire-then-cancel release, background lease renewal, compare-and-delete
// stale-owner safety, and pinned degradation with alarmed fallback.
public sealed class RedisPasswordVerificationGateTests(RedisFixture fixture) : IClassFixture<RedisFixture>
{
    private PasswordVerificationGate NewRedisGate(
        string ns,
        ILogger<PasswordVerificationGate>? logger = null,
        TimeSpan? leaseTtl = null,
        TimeSpan? renewInterval = null,
        TimeSpan? pollDelay = null) =>
        new(
            new RedisLease(fixture.Redis, ns),
            TimeProvider.System,
            logger ?? NullLogger<PasswordVerificationGate>.Instance,
            leaseTtl,
            renewInterval,
            pollDelay);

    [Fact]
    public async Task TwoGatesSharingRedis_SerializeSameKey_AndRunDifferentFarmsOrEmailsConcurrently()
    {
        var ns = Guid.NewGuid().ToString("N");
        var gateA = NewRedisGate(ns);
        var gateB = NewRedisGate(ns);
        var farmA = Guid.NewGuid();
        var farmB = Guid.NewGuid();
        const string email = "SHARED@TEST.LOCAL";

        var active = 0;
        var maxActive = 0;
        Task<bool> RunOne(PasswordVerificationGate gate) =>
            gate.RunForEmailAsync(farmA, email, async _ =>
            {
                var current = Interlocked.Increment(ref active);
                UpdateMax(ref maxActive, current);
                await Task.Delay(25);
                Interlocked.Decrement(ref active);
                return true;
            }, CancellationToken.None);

        var results = await Task.WhenAll(
            Enumerable.Range(0, 4).Select(_ => RunOne(gateA))
                .Concat(Enumerable.Range(0, 4).Select(_ => RunOne(gateB))));

        Assert.All(results, Assert.True);
        Assert.Equal(1, maxActive);
        Assert.Equal(0, gateA.ActiveKeyCount);
        Assert.Equal(0, gateB.ActiveKeyCount);

        var entered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var release = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var heldOnA = gateA.RunForEmailAsync(farmA, email, async _ =>
        {
            entered.TrySetResult();
            await release.Task;
            return "farmA";
        }, CancellationToken.None);
        await entered.Task.WaitAsync(TimeSpan.FromSeconds(5));

        try
        {
            var otherFarm = await gateB.RunForEmailAsync(
                farmB, email, _ => Task.FromResult("farmB"), CancellationToken.None)
                .WaitAsync(TimeSpan.FromSeconds(3));
            var otherEmail = await gateB.RunForEmailAsync(
                farmA, "OTHER@TEST.LOCAL", _ => Task.FromResult("other"), CancellationToken.None)
                .WaitAsync(TimeSpan.FromSeconds(3));
            var userIdKey = await gateB.RunForUserIdAsync(
                farmA, Guid.NewGuid(), _ => Task.FromResult("uid"), CancellationToken.None)
                .WaitAsync(TimeSpan.FromSeconds(3));

            Assert.Equal("farmB", otherFarm);
            Assert.Equal("other", otherEmail);
            Assert.Equal("uid", userIdKey);
        }
        finally
        {
            release.TrySetResult();
        }

        Assert.Equal("farmA", await heldOnA.WaitAsync(TimeSpan.FromSeconds(5)));
        Assert.Equal(0, gateA.ActiveKeyCount);
        Assert.Equal(0, gateB.ActiveKeyCount);
    }

    [Fact]
    public async Task RedisKey_ContainsNoRawEmailPii_AndUsesConfiguredNamespace()
    {
        var ns = $"ns-{Guid.NewGuid():N}";
        var gate = NewRedisGate(ns);
        var accountId = Guid.NewGuid();
        const string email = "PRIVATE.FARMER@TEST.LOCAL";
        var expectedHash = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes($"e:{email}")));
        var expectedKey = $"{ns}:lease:pwd-verify:{accountId:N}:{expectedHash}";

        List<string>? keysWhileHeld = null;
        await gate.RunForEmailAsync(accountId, email, async _ =>
        {
            keysWhileHeld = await ListKeysAsync(ns);
            return true;
        }, CancellationToken.None);

        Assert.NotNull(keysWhileHeld);
        Assert.Equal([expectedKey], keysWhileHeld);
        Assert.DoesNotContain(keysWhileHeld, k =>
            k.Contains("PRIVATE.FARMER", StringComparison.OrdinalIgnoreCase)
            || k.Contains("TEST.LOCAL", StringComparison.OrdinalIgnoreCase));
        Assert.Empty(await ListKeysAsync(ns));
    }

    [Fact]
    public async Task CancelledWaiter_WhileOtherInstanceHoldsRedisLease_ExitsPromptly_AndPreservesHoldersLease()
    {
        var ns = Guid.NewGuid().ToString("N");
        var gateA = NewRedisGate(ns, pollDelay: TimeSpan.FromMilliseconds(15));
        var gateB = NewRedisGate(ns, pollDelay: TimeSpan.FromMilliseconds(15));
        var gateC = NewRedisGate(ns, pollDelay: TimeSpan.FromMilliseconds(15));
        var accountId = Guid.NewGuid();
        const string email = "CANCEL-REDIS@TEST.LOCAL";

        var holdEntered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var releaseHold = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var holder = gateA.RunForEmailAsync(accountId, email, async _ =>
        {
            holdEntered.TrySetResult();
            await releaseHold.Task;
            return "holder";
        }, CancellationToken.None);
        await holdEntered.Task.WaitAsync(TimeSpan.FromSeconds(5));

        try
        {
            using var cancelB = new CancellationTokenSource(TimeSpan.FromMilliseconds(80));
            await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
                gateB.RunForEmailAsync(accountId, email, _ => Task.FromResult("b"), cancelB.Token)
                    .WaitAsync(TimeSpan.FromSeconds(3)));
            Assert.Equal(0, gateB.ActiveKeyCount);

            // Gate A's lease must still be held (cancelled Gate B did not release it).
            var cEntered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            var cTask = gateC.RunForEmailAsync(accountId, email, _ =>
            {
                cEntered.TrySetResult();
                return Task.FromResult("c");
            }, CancellationToken.None);

            Assert.NotSame(cEntered.Task, await Task.WhenAny(cEntered.Task, Task.Delay(120)));

            releaseHold.TrySetResult();
            Assert.Equal("holder", await holder.WaitAsync(TimeSpan.FromSeconds(5)));
            Assert.Equal("c", await cTask.WaitAsync(TimeSpan.FromSeconds(5)));
        }
        finally
        {
            releaseHold.TrySetResult();
        }

        Assert.Equal(0, gateA.ActiveKeyCount);
        Assert.Equal(0, gateB.ActiveKeyCount);
        Assert.Equal(0, gateC.ActiveKeyCount);
    }

    [Fact]
    public async Task AcquireThenCancel_StillReleasesAcquiredRedisLease()
    {
        using var cts = new CancellationTokenSource();
        var stub = new CancelOnAcquireLease(cts);
        var gate = new PasswordVerificationGate(
            stub, TimeProvider.System, NullLogger<PasswordVerificationGate>.Instance);

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
            gate.RunForEmailAsync(Guid.NewGuid(), "RACE@TEST.LOCAL", _ => Task.FromResult(1), cts.Token));

        Assert.Equal(1, stub.AcquireCalls);
        Assert.Equal(1, stub.ReleaseCalls);
        Assert.Equal(stub.LastAcquiredOwner, stub.LastReleasedOwner);
        Assert.Equal(0, gate.ActiveKeyCount);
    }

    [Fact]
    public async Task LeaseRenewal_KeepsLongRunningActionAlivePastTtl()
    {
        var ns = Guid.NewGuid().ToString("N");
        var ttl = TimeSpan.FromMilliseconds(200);
        var renew = TimeSpan.FromMilliseconds(70);
        var poll = TimeSpan.FromMilliseconds(15);
        var gateA = NewRedisGate(ns, leaseTtl: ttl, renewInterval: renew, pollDelay: poll);
        var gateB = NewRedisGate(ns, leaseTtl: ttl, renewInterval: renew, pollDelay: poll);
        var accountId = Guid.NewGuid();
        const string email = "RENEW@TEST.LOCAL";

        var aEntered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var aCompleted = false;
        var bObservedAStillRunning = false;

        var taskA = gateA.RunForEmailAsync(accountId, email, async _ =>
        {
            aEntered.TrySetResult();
            await Task.Delay(450);
            Volatile.Write(ref aCompleted, true);
            return "a";
        }, CancellationToken.None);

        await aEntered.Task.WaitAsync(TimeSpan.FromSeconds(5));
        // Wait past the original 200 ms TTL before Gate B attempts acquisition.
        await Task.Delay(260);

        var taskB = gateB.RunForEmailAsync(accountId, email, _ =>
        {
            bObservedAStillRunning = !Volatile.Read(ref aCompleted);
            return Task.FromResult("b");
        }, CancellationToken.None);

        Assert.Equal("a", await taskA.WaitAsync(TimeSpan.FromSeconds(5)));
        Assert.Equal("b", await taskB.WaitAsync(TimeSpan.FromSeconds(5)));
        Assert.False(bObservedAStillRunning, "Gate B entered before Gate A finished; lease renewal failed.");
    }

    [Fact]
    public async Task ExpiredAndReacquiredLease_IsNotReleasedByStaleOwner()
    {
        var ns = Guid.NewGuid().ToString("N");
        var ttl = TimeSpan.FromMilliseconds(150);
        var gateA = NewRedisGate(ns, leaseTtl: ttl, renewInterval: TimeSpan.FromHours(1), pollDelay: TimeSpan.FromMilliseconds(15));
        var gateB = NewRedisGate(ns, leaseTtl: TimeSpan.FromSeconds(5), renewInterval: TimeSpan.FromSeconds(2), pollDelay: TimeSpan.FromMilliseconds(15));
        var gateC = NewRedisGate(ns, leaseTtl: TimeSpan.FromSeconds(5), renewInterval: TimeSpan.FromSeconds(2), pollDelay: TimeSpan.FromMilliseconds(15));
        var accountId = Guid.NewGuid();
        const string email = "STALE@TEST.LOCAL";

        var aEntered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var aRelease = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var bEntered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var bRelease = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);

        var taskA = gateA.RunForEmailAsync(accountId, email, async _ =>
        {
            aEntered.TrySetResult();
            await aRelease.Task;
            return "a";
        }, CancellationToken.None);
        await aEntered.Task.WaitAsync(TimeSpan.FromSeconds(5));

        // Let Gate A's non-renewing lease expire so Gate B legitimately acquires it.
        await Task.Delay(250);

        var taskB = gateB.RunForEmailAsync(accountId, email, async _ =>
        {
            bEntered.TrySetResult();
            await bRelease.Task;
            return "b";
        }, CancellationToken.None);
        await bEntered.Task.WaitAsync(TimeSpan.FromSeconds(5));

        // Stale Gate A exits and calls compare-and-delete release; Gate B must remain locked.
        aRelease.TrySetResult();
        Assert.Equal("a", await taskA.WaitAsync(TimeSpan.FromSeconds(5)));

        var cEntered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var taskC = gateC.RunForEmailAsync(accountId, email, _ =>
        {
            cEntered.TrySetResult();
            return Task.FromResult("c");
        }, CancellationToken.None);

        try
        {
            Assert.NotSame(cEntered.Task, await Task.WhenAny(cEntered.Task, Task.Delay(120)));
        }
        finally
        {
            bRelease.TrySetResult();
        }

        Assert.Equal("b", await taskB.WaitAsync(TimeSpan.FromSeconds(5)));
        Assert.Equal("c", await taskC.WaitAsync(TimeSpan.FromSeconds(5)));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task RedisOutageOnAcquire_AlarmsAndFallsBackLocally_WithoutCallingRelease(bool isTimeout)
    {
        var logger = new RecordingLogger();
        var stub = new ThrowingAcquireLease(() => isTimeout
            ? new RedisTimeoutException(CommandFlags.None, "timeout", CommandStatus.Unknown)
            : new RedisException("down"));
        var gate = new PasswordVerificationGate(stub, TimeProvider.System, logger);
        var accountId = Guid.NewGuid();
        const string email = "OUTAGE@TEST.LOCAL";

        var active = 0;
        var maxActive = 0;
        var results = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ =>
            gate.RunForEmailAsync(accountId, email, async _ =>
            {
                var current = Interlocked.Increment(ref active);
                UpdateMax(ref maxActive, current);
                await Task.Delay(20);
                Interlocked.Decrement(ref active);
                return "ok";
            }, CancellationToken.None)));

        Assert.All(results, r => Assert.Equal("ok", r));
        Assert.Equal(1, maxActive);
        Assert.Equal(0, stub.ReleaseCalls);
        Assert.Equal(4, logger.Warnings.Count);
        Assert.All(logger.Warnings, w =>
        {
            Assert.Contains(SecurityEvents.SharedStateRedisUnavailable, w);
            Assert.Contains($"capability={PasswordVerificationGate.Capability}", w);
        });
        Assert.Equal(0, gate.ActiveKeyCount);
    }

    [Fact]
    public async Task NonRedisExceptionOnAcquire_PropagatesFailClosedWithoutAlarm()
    {
        var logger = new RecordingLogger();
        var stub = new ThrowingAcquireLease(() => new InvalidOperationException("bug"));
        var gate = new PasswordVerificationGate(stub, TimeProvider.System, logger);

        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            gate.RunForEmailAsync(Guid.NewGuid(), "BUG@TEST.LOCAL", _ => Task.FromResult(1), CancellationToken.None));

        Assert.Empty(logger.Warnings);
        Assert.Equal(0, stub.ReleaseCalls);
        Assert.Equal(0, gate.ActiveKeyCount);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task RedisOutageOnRelease_AlarmsAndDoesNotFailCompletedAction(bool isTimeout)
    {
        var logger = new RecordingLogger();
        var stub = new ThrowingReleaseLease(() => isTimeout
            ? new RedisTimeoutException(CommandFlags.None, "timeout", CommandStatus.Unknown)
            : new RedisException("down"));
        var gate = new PasswordVerificationGate(stub, TimeProvider.System, logger);

        var result = await gate.RunForEmailAsync(
            Guid.NewGuid(), "REL@TEST.LOCAL", _ => Task.FromResult("completed"), CancellationToken.None);

        Assert.Equal("completed", result);
        var warning = Assert.Single(logger.Warnings);
        Assert.Contains(SecurityEvents.SharedStateRedisUnavailable, warning);
        Assert.Contains($"capability={PasswordVerificationGate.Capability}", warning);
        Assert.Equal(0, gate.ActiveKeyCount);
    }

    [Fact]
    public async Task RedisOutageOnRenewal_AlarmsAndStillCompletesAndReleases()
    {
        var logger = new RecordingLogger();
        var stub = new ThrowingRenewLease();
        var gate = new PasswordVerificationGate(
            stub, TimeProvider.System, logger,
            leaseTtl: TimeSpan.FromMilliseconds(200),
            renewInterval: TimeSpan.FromMilliseconds(30),
            pollDelay: TimeSpan.FromMilliseconds(15));

        var result = await gate.RunForEmailAsync(Guid.NewGuid(), "RENEW-ERR@TEST.LOCAL", async _ =>
        {
            await stub.RenewAttempted.WaitAsync(TimeSpan.FromSeconds(3));
            return "ok";
        }, CancellationToken.None);

        Assert.Equal("ok", result);
        Assert.Equal(1, stub.ReleaseCalls);
        Assert.Contains(logger.Warnings, w =>
            w.Contains(SecurityEvents.SharedStateRedisUnavailable, StringComparison.Ordinal)
            && w.Contains($"capability={PasswordVerificationGate.Capability}", StringComparison.Ordinal));
        Assert.Equal(0, gate.ActiveKeyCount);
    }

    [Fact]
    public async Task NonRedisExceptionOnRelease_LogsWarning_AndPreservesCompletedResultAndActionException()
    {
        var logger = new RecordingLogger();
        var stub = new ThrowingReleaseLease(() => new ObjectDisposedException("ConnectionMultiplexer"));
        var gate = new PasswordVerificationGate(stub, TimeProvider.System, logger);

        string? result = null;
        var releaseEx = await Record.ExceptionAsync(async () =>
            result = await gate.RunForEmailAsync(
                Guid.NewGuid(), "REL-DISPOSED@TEST.LOCAL", _ => Task.FromResult("completed"), CancellationToken.None));

        Assert.Null(releaseEx);
        Assert.Equal("completed", result);
        var firstWarning = Assert.Single(logger.WarningEntries);
        Assert.IsType<ObjectDisposedException>(firstWarning.Exception);
        Assert.Contains($"capability={PasswordVerificationGate.Capability}", firstWarning.Message);
        Assert.DoesNotContain(SecurityEvents.SharedStateRedisUnavailable, firstWarning.Message);

        var actionEx = await Assert.ThrowsAsync<InvalidOperationException>(() =>
            gate.RunForEmailAsync<int>(
                Guid.NewGuid(), "REL-MASK@TEST.LOCAL",
                _ => Task.FromException<int>(new InvalidOperationException("action failed")),
                CancellationToken.None));

        Assert.Equal("action failed", actionEx.Message);
        Assert.Equal(2, logger.WarningEntries.Count);
        Assert.IsType<ObjectDisposedException>(logger.WarningEntries[1].Exception);
        Assert.Equal(0, gate.ActiveKeyCount);
    }

    [Fact]
    public async Task NonRedisExceptionOnRenewal_LogsWarningContinuesLoopAndReleases()
    {
        var logger = new RecordingLogger();
        var stub = new ThrowingRenewLease(() => new ObjectDisposedException("ConnectionMultiplexer"));
        var gate = new PasswordVerificationGate(
            stub, TimeProvider.System, logger,
            leaseTtl: TimeSpan.FromMilliseconds(200),
            renewInterval: TimeSpan.FromMilliseconds(30),
            pollDelay: TimeSpan.FromMilliseconds(15));

        var result = await gate.RunForEmailAsync(Guid.NewGuid(), "RENEW-DISPOSED@TEST.LOCAL", async _ =>
        {
            await stub.RenewAttempted.WaitAsync(TimeSpan.FromSeconds(3));
            await Task.WhenAny(stub.SecondRenewAttempted, Task.Delay(250));
            return "ok";
        }, CancellationToken.None);

        Assert.Equal("ok", result);
        Assert.Equal(1, stub.ReleaseCalls);
        Assert.True(stub.RenewCalls >= 2, $"expected renewal loop to continue after non-Redis fault; saw {stub.RenewCalls} call(s)");
        var faultWarning = Assert.Single(logger.WarningEntries, e => e.Exception is ObjectDisposedException);
        Assert.Contains($"capability={PasswordVerificationGate.Capability}", faultWarning.Message);
        Assert.DoesNotContain(SecurityEvents.SharedStateRedisUnavailable, faultWarning.Message);
        Assert.Equal(0, gate.ActiveKeyCount);
    }

    [Fact]
    public async Task LostLeaseOnRenewal_LogsWarningExitsRenewalLoopAndStillReleases()
    {
        var logger = new RecordingLogger();
        var stub = new LostLeaseOnRenew();
        var gate = new PasswordVerificationGate(
            stub, TimeProvider.System, logger,
            leaseTtl: TimeSpan.FromMilliseconds(200),
            renewInterval: TimeSpan.FromMilliseconds(25),
            pollDelay: TimeSpan.FromMilliseconds(15));

        const string email = "LOST-LEASE-SECRET@TEST.LOCAL";
        var result = await gate.RunForEmailAsync(Guid.NewGuid(), email, async _ =>
        {
            await stub.RenewAttempted.WaitAsync(TimeSpan.FromSeconds(3));
            await Task.Delay(90);
            return "ok";
        }, CancellationToken.None);

        Assert.Equal("ok", result);
        Assert.Equal(1, stub.RenewCalls);
        Assert.Equal(1, stub.ReleaseCalls);
        var warning = Assert.Single(logger.WarningEntries);
        Assert.Null(warning.Exception);
        Assert.Contains($"capability={PasswordVerificationGate.Capability}", warning.Message);
        Assert.DoesNotContain("LOST-LEASE-SECRET", warning.Message, StringComparison.OrdinalIgnoreCase);
        Assert.Equal(0, gate.ActiveKeyCount);
    }

    private async Task<List<string>> ListKeysAsync(string ns)
    {
        var keys = new List<string>();
        foreach (var endpoint in fixture.Redis.GetEndPoints())
        {
            var server = fixture.Redis.GetServer(endpoint);
            await foreach (var key in server.KeysAsync(pattern: $"{ns}:*"))
                keys.Add(key.ToString());
        }

        return keys;
    }

    private static void UpdateMax(ref int target, int candidate)
    {
        while (true)
        {
            var current = Volatile.Read(ref target);
            if (candidate <= current || Interlocked.CompareExchange(ref target, candidate, current) == current)
                return;
        }
    }

    private sealed class CancelOnAcquireLease(CancellationTokenSource cts) : IAsyncLease
    {
        public int AcquireCalls;
        public int ReleaseCalls;
        public string? LastAcquiredOwner;
        public string? LastReleasedOwner;

        public Task<bool> TryAcquireAsync(string key, string owner, TimeSpan ttl)
        {
            Interlocked.Increment(ref AcquireCalls);
            LastAcquiredOwner = owner;
            cts.Cancel();
            return Task.FromResult(true);
        }

        public Task<bool> RenewAsync(string key, string owner, TimeSpan ttl) => Task.FromResult(true);

        public Task<bool> ReleaseAsync(string key, string owner)
        {
            Interlocked.Increment(ref ReleaseCalls);
            LastReleasedOwner = owner;
            return Task.FromResult(true);
        }
    }

    private sealed class ThrowingAcquireLease(Func<Exception> exceptionFactory) : IAsyncLease
    {
        public int ReleaseCalls;

        public Task<bool> TryAcquireAsync(string key, string owner, TimeSpan ttl) =>
            Task.FromException<bool>(exceptionFactory());

        public Task<bool> RenewAsync(string key, string owner, TimeSpan ttl) => Task.FromResult(true);

        public Task<bool> ReleaseAsync(string key, string owner)
        {
            Interlocked.Increment(ref ReleaseCalls);
            return Task.FromResult(true);
        }
    }

    private sealed class ThrowingReleaseLease(Func<Exception> exceptionFactory) : IAsyncLease
    {
        public Task<bool> TryAcquireAsync(string key, string owner, TimeSpan ttl) => Task.FromResult(true);
        public Task<bool> RenewAsync(string key, string owner, TimeSpan ttl) => Task.FromResult(true);
        public Task<bool> ReleaseAsync(string key, string owner) =>
            Task.FromException<bool>(exceptionFactory());
    }

    private sealed class ThrowingRenewLease(Func<Exception>? firstFault = null) : IAsyncLease
    {
        private readonly Func<Exception> _firstFault = firstFault ?? (() => new RedisException("renew down"));
        private readonly TaskCompletionSource _renewAttempted = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private readonly TaskCompletionSource _secondRenewAttempted = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private int _renewCalls;
        public int ReleaseCalls;

        public int RenewCalls => Volatile.Read(ref _renewCalls);
        public Task RenewAttempted => _renewAttempted.Task;
        public Task SecondRenewAttempted => _secondRenewAttempted.Task;

        public Task<bool> TryAcquireAsync(string key, string owner, TimeSpan ttl) => Task.FromResult(true);

        public Task<bool> RenewAsync(string key, string owner, TimeSpan ttl)
        {
            var call = Interlocked.Increment(ref _renewCalls);
            if (call == 1)
            {
                _renewAttempted.TrySetResult();
                return Task.FromException<bool>(_firstFault());
            }

            if (call == 2)
                _secondRenewAttempted.TrySetResult();

            return Task.FromResult(true);
        }

        public Task<bool> ReleaseAsync(string key, string owner)
        {
            Interlocked.Increment(ref ReleaseCalls);
            return Task.FromResult(true);
        }
    }

    private sealed class LostLeaseOnRenew : IAsyncLease
    {
        private readonly TaskCompletionSource _renewAttempted = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private int _renewCalls;
        public int ReleaseCalls;

        public int RenewCalls => Volatile.Read(ref _renewCalls);
        public Task RenewAttempted => _renewAttempted.Task;

        public Task<bool> TryAcquireAsync(string key, string owner, TimeSpan ttl) => Task.FromResult(true);

        public Task<bool> RenewAsync(string key, string owner, TimeSpan ttl)
        {
            Interlocked.Increment(ref _renewCalls);
            _renewAttempted.TrySetResult();
            return Task.FromResult(false);
        }

        public Task<bool> ReleaseAsync(string key, string owner)
        {
            Interlocked.Increment(ref ReleaseCalls);
            return Task.FromResult(true);
        }
    }

    private sealed record WarningEntry(string Message, Exception? Exception);

    private sealed class RecordingLogger : ILogger<PasswordVerificationGate>
    {
        private readonly object _lock = new();
        private readonly List<WarningEntry> _warnings = [];

        public List<string> Warnings
        {
            get
            {
                lock (_lock)
                    return _warnings.Select(w => w.Message).ToList();
            }
        }

        public List<WarningEntry> WarningEntries
        {
            get
            {
                lock (_lock)
                    return [.. _warnings];
            }
        }

        public IDisposable BeginScope<TState>(TState state) where TState : notnull => NullScope.Instance;
        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception,
            Func<TState, Exception?, string> formatter)
        {
            if (logLevel != LogLevel.Warning)
                return;
            lock (_lock)
                _warnings.Add(new WarningEntry(formatter(state, exception), exception));
        }

        private sealed class NullScope : IDisposable
        {
            public static readonly NullScope Instance = new();
            public void Dispose() { }
        }
    }
}
