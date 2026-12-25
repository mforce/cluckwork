using System.Security.Cryptography;
using System.Text;
using Cluckwork.Application.Common;
using Cluckwork.Infrastructure.SharedState;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using StackExchange.Redis;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

// #1626: two-tier per-key serialization gate for password verification across
// login, step-up, and change-password.
//
// Tier 1 (local): each active (accountId, discriminator) key owns a
// reference-counted SemaphoreSlim(1, 1) removed and disposed in finally when
// Waiters reaches 0. A burst hitting one replica queues locally so at most one
// waiter per replica per key ever polls Redis.
//
// Tier 2 (shared, when SharedState:Redis:ConnectionString is configured): the
// local front-runner acquires a per-key Redis lease
// ("{KeyNamespace}:lease:pwd-verify:{accountId:N}:{sha256Hex}") with a random
// owner token, periodic renewal, and compare-and-delete Lua release in finally
// (released before the local semaphore so the next local waiter wins Redis
// immediately). Discriminators are SHA-256 hashed so raw emails never appear
// in Redis keys or logs.
//
// Pinned degradation (#543/#545): when Redis is blank, IAsyncLease is not
// registered and the gate runs purely on Tier 1 with zero Redis calls or
// warnings. When Redis throws RedisException or RedisTimeoutException on
// acquire, alarms SharedState.RedisUnavailable
// (capability=password-verification) and proceeds pinned to Tier 1 without
// releasing on Redis; non-Redis acquire exceptions propagate fail-closed.
// Release and renewal catch all exceptions (alarming Redis faults via
// SharedState.RedisUnavailable and logging a warning on unexpected non-Redis
// faults) so teardown/client errors never replace a completed action's result
// or mask an action exception. Lost leases (RenewAsync returning false) log a
// warning before exiting the renewal loop.
internal sealed class PasswordVerificationGate
{
    internal const string Capability = "password-verification";

    private static readonly TimeSpan DefaultLeaseTtl = TimeSpan.FromSeconds(15);
    private static readonly TimeSpan DefaultRenewInterval = TimeSpan.FromSeconds(5);
    private static readonly TimeSpan DefaultPollDelay = TimeSpan.FromMilliseconds(15);

    private readonly record struct GateKey(Guid AccountId, string Discriminator);

    private sealed class Entry
    {
        public readonly SemaphoreSlim Semaphore = new(1, 1);
        public int Waiters;
    }

    private readonly IAsyncLease? _redisLease;
    private readonly TimeProvider _clock;
    private readonly ILogger<PasswordVerificationGate> _logger;
    private readonly TimeSpan _leaseTtl;
    private readonly TimeSpan _renewInterval;
    private readonly TimeSpan _pollDelay;
    private readonly object _tableLock = new();
    private readonly Dictionary<GateKey, Entry> _entries = new();

    public PasswordVerificationGate(
        ILogger<PasswordVerificationGate> logger,
        TimeProvider clock,
        IAsyncLease? redisLease = null)
        : this(redisLease, clock, logger)
    {
    }

    internal PasswordVerificationGate()
        : this(redisLease: null, TimeProvider.System, NullLogger<PasswordVerificationGate>.Instance)
    {
    }

    internal PasswordVerificationGate(
        IAsyncLease? redisLease,
        TimeProvider clock,
        ILogger<PasswordVerificationGate> logger,
        TimeSpan? leaseTtl = null,
        TimeSpan? renewInterval = null,
        TimeSpan? pollDelay = null)
    {
        ArgumentNullException.ThrowIfNull(clock);
        ArgumentNullException.ThrowIfNull(logger);
        var ttl = leaseTtl ?? DefaultLeaseTtl;
        var renew = renewInterval ?? DefaultRenewInterval;
        var poll = pollDelay ?? DefaultPollDelay;
        ArgumentOutOfRangeException.ThrowIfLessThanOrEqual(ttl, TimeSpan.Zero);
        ArgumentOutOfRangeException.ThrowIfLessThanOrEqual(renew, TimeSpan.Zero);
        ArgumentOutOfRangeException.ThrowIfLessThanOrEqual(poll, TimeSpan.Zero);

        _redisLease = redisLease;
        _clock = clock;
        _logger = logger;
        _leaseTtl = ttl;
        _renewInterval = renew;
        _pollDelay = poll;
    }

    internal int ActiveKeyCount
    {
        get
        {
            lock (_tableLock)
                return _entries.Count;
        }
    }

    internal static string BuildLeaseKey(Guid accountId, string discriminator)
    {
        var hash = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(discriminator)));
        return $"pwd-verify:{accountId:N}:{hash}";
    }

    internal Task<T> RunForEmailAsync<T>(
        Guid accountId, string normalizedEmail, Func<CancellationToken, Task<T>> action, CancellationToken ct) =>
        RunForKeyAsync(new GateKey(accountId, $"e:{normalizedEmail}"), action, ct);

    internal Task<T> RunForUserIdAsync<T>(
        Guid accountId, Guid userId, Func<CancellationToken, Task<T>> action, CancellationToken ct) =>
        RunForKeyAsync(new GateKey(accountId, $"u:{userId:N}"), action, ct);

    private async Task<T> RunForKeyAsync<T>(
        GateKey key, Func<CancellationToken, Task<T>> action, CancellationToken ct)
    {
        Entry entry;
        lock (_tableLock)
        {
            if (!_entries.TryGetValue(key, out entry!))
            {
                entry = new Entry();
                _entries[key] = entry;
            }

            entry.Waiters++;
        }

        var acquiredLocal = false;
        try
        {
            await entry.Semaphore.WaitAsync(ct).ConfigureAwait(false);
            acquiredLocal = true;
            return _redisLease is null
                ? await action(ct).ConfigureAwait(false)
                : await RunWithRedisLeaseAsync(key, action, ct).ConfigureAwait(false);
        }
        finally
        {
            if (acquiredLocal)
                entry.Semaphore.Release();

            var dispose = false;
            lock (_tableLock)
            {
                if (--entry.Waiters == 0)
                {
                    _entries.Remove(key);
                    dispose = true;
                }
            }

            if (dispose)
                entry.Semaphore.Dispose();
        }
    }

    private async Task<T> RunWithRedisLeaseAsync<T>(
        GateKey key, Func<CancellationToken, Task<T>> action, CancellationToken ct)
    {
        var lease = _redisLease!;
        var leaseKey = BuildLeaseKey(key.AccountId, key.Discriminator);
        var owner = Guid.NewGuid().ToString("N");
        var acquiredRedis = false;
        CancellationTokenSource? renewalCts = null;
        Task? renewalTask = null;

        try
        {
            while (true)
            {
                ct.ThrowIfCancellationRequested();
                try
                {
                    if (await lease.TryAcquireAsync(leaseKey, owner, _leaseTtl).ConfigureAwait(false))
                    {
                        acquiredRedis = true;
                        break;
                    }
                }
                catch (Exception ex) when (ex is RedisException or RedisTimeoutException)
                {
                    AlarmRedisUnavailable();
                    break;
                }

                await Task.Delay(_pollDelay, _clock, ct).ConfigureAwait(false);
            }

            if (acquiredRedis)
            {
                ct.ThrowIfCancellationRequested();
                renewalCts = new CancellationTokenSource();
                renewalTask = RenewLeaseLoopAsync(lease, leaseKey, owner, renewalCts.Token);
            }

            return await action(ct).ConfigureAwait(false);
        }
        finally
        {
            if (renewalCts is not null)
            {
                await renewalCts.CancelAsync().ConfigureAwait(false);
                try
                {
                    await renewalTask!.ConfigureAwait(false);
                }
                catch (Exception)
                {
                }

                renewalCts.Dispose();
            }

            if (acquiredRedis)
            {
                try
                {
                    await lease.ReleaseAsync(leaseKey, owner).ConfigureAwait(false);
                }
                catch (Exception ex) when (ex is RedisException or RedisTimeoutException)
                {
                    AlarmRedisUnavailable();
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex,
                        "Unexpected error releasing password verification Redis lease capability={Capability}",
                        Capability);
                }
            }
        }
    }

    private async Task RenewLeaseLoopAsync(
        IAsyncLease lease, string leaseKey, string owner, CancellationToken token)
    {
        try
        {
            while (!token.IsCancellationRequested)
            {
                await Task.Delay(_renewInterval, _clock, token).ConfigureAwait(false);
                if (token.IsCancellationRequested)
                    break;

                try
                {
                    if (!await lease.RenewAsync(leaseKey, owner, _leaseTtl).ConfigureAwait(false))
                    {
                        _logger.LogWarning(
                            "Password verification Redis lease lost before completion capability={Capability}",
                            Capability);
                        return;
                    }
                }
                catch (Exception ex) when (ex is RedisException or RedisTimeoutException)
                {
                    AlarmRedisUnavailable();
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex,
                        "Unexpected error renewing password verification Redis lease capability={Capability}",
                        Capability);
                }
            }
        }
        catch (OperationCanceledException)
        {
        }
    }

    private void AlarmRedisUnavailable() =>
        _logger.LogWarning("{SecurityEvent} capability={Capability}",
            SecurityEvents.SharedStateRedisUnavailable, Capability);
}
