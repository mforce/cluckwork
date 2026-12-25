using StackExchange.Redis;

namespace Cluckwork.Infrastructure.SharedState;

// #543, #1626 — Redis <see cref="ILease"/> and <see cref="IAsyncLease"/>
// (shared, multi-replica).
//
// Acquire is the native atomic SET-if-not-exists-with-expiry (value = the
// owner token); renew and release are compare-and-* Lua scripts, so a dead
// holder's lease is reclaimed by TTL and a previous holder can never release
// a lease that was re-granted to someone else. Every key carries a "lease:"
// capability infix so it can never collide with a claim-once key of the same
// logical name.
internal sealed class RedisLease(IConnectionMultiplexer redis, string keyNamespace) : ILease, IAsyncLease
{
    private const string RenewScript = """
        if redis.call('GET', KEYS[1]) == ARGV[1] then
          return redis.call('PEXPIRE', KEYS[1], ARGV[2])
        else
          return 0
        end
        """;

    private const string ReleaseScript = """
        if redis.call('GET', KEYS[1]) == ARGV[1] then
          return redis.call('DEL', KEYS[1])
        else
          return 0
        end
        """;

    public bool TryAcquire(string key, string owner, TimeSpan ttl)
    {
        var leaseKey = LeaseKey(key, owner, ttl);
        return redis.GetDatabase().StringSet(leaseKey, owner, ttl, when: When.NotExists);
    }

    public bool Renew(string key, string owner, TimeSpan ttl)
    {
        var leaseKey = LeaseKey(key, owner, ttl);
        var result = redis.GetDatabase().ScriptEvaluate(
            RenewScript,
            new RedisKey[] { leaseKey },
            new RedisValue[] { owner, (long)ttl.TotalMilliseconds });
        return (long)result == 1;
    }

    public bool Release(string key, string owner)
    {
        var leaseKey = LeaseKey(key, owner);
        var result = redis.GetDatabase().ScriptEvaluate(
            ReleaseScript,
            new RedisKey[] { leaseKey },
            new RedisValue[] { owner });
        return (long)result == 1;
    }

    public Task<bool> TryAcquireAsync(string key, string owner, TimeSpan ttl)
    {
        var leaseKey = LeaseKey(key, owner, ttl);
        return redis.GetDatabase().StringSetAsync(leaseKey, owner, ttl, when: When.NotExists);
    }

    public async Task<bool> RenewAsync(string key, string owner, TimeSpan ttl)
    {
        var leaseKey = LeaseKey(key, owner, ttl);
        var result = await redis.GetDatabase().ScriptEvaluateAsync(
            RenewScript,
            new RedisKey[] { leaseKey },
            new RedisValue[] { owner, (long)ttl.TotalMilliseconds }).ConfigureAwait(false);
        return (long)result == 1;
    }

    public async Task<bool> ReleaseAsync(string key, string owner)
    {
        var leaseKey = LeaseKey(key, owner);
        var result = await redis.GetDatabase().ScriptEvaluateAsync(
            ReleaseScript,
            new RedisKey[] { leaseKey },
            new RedisValue[] { owner }).ConfigureAwait(false);
        return (long)result == 1;
    }

    private string LeaseKey(string key, string owner)
    {
        ArgumentNullException.ThrowIfNull(key);
        ArgumentNullException.ThrowIfNull(owner);
        return $"{keyNamespace}:lease:{key}";
    }

    private string LeaseKey(string key, string owner, TimeSpan ttl)
    {
        var leaseKey = LeaseKey(key, owner);
        if (ttl <= TimeSpan.Zero)
            throw new ArgumentOutOfRangeException(nameof(ttl));
        return leaseKey;
    }
}
