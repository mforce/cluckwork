namespace Cluckwork.Infrastructure.SharedState;

// #1626 — async companion to ILease for callers that wait on a shared lease
// across replicas without blocking a thread-pool thread. StackExchange.Redis
// IDatabase async commands take no CancellationToken, so callers enforce
// cancellation in their wait loop and run compare-and-delete release to
// completion in finally.
internal interface IAsyncLease
{
    Task<bool> TryAcquireAsync(string key, string owner, TimeSpan ttl);

    Task<bool> RenewAsync(string key, string owner, TimeSpan ttl);

    Task<bool> ReleaseAsync(string key, string owner);
}
