namespace Cluckwork.Infrastructure.Modules.Access.Identity;

// #1626: reference-counted per-key in-process serialization gate for password
// verification across login, step-up, and change-password.
//
// Each active (accountId, discriminator) key owns its own SemaphoreSlim(1, 1)
// whose entry is removed and disposed in finally as soon as its waiter count
// drops to 0. Distinct keys (including different farms sharing the same email
// address) never collide or block each other.
//
// Login derives its key from (accountId, normalizedEmail) before touching
// Postgres so existing-email and missing-email parallel bursts serialize
// identically without holding any database connection across PBKDF2. Step-up
// and change-password resolve (NormalizedEmail, CredentialEpoch) via one
// untracked read before entering the gate so mixed-route bursts for the same
// user share the same key (falling back to the userId key only when null).
//
// #271 single-serving-instance inventory: this gate is process-local state;
// scaling beyond one serving API replica requires moving it to a shared store.
internal sealed class PasswordVerificationGate
{
    private readonly record struct GateKey(Guid AccountId, string Discriminator);

    private sealed class Entry
    {
        public readonly SemaphoreSlim Semaphore = new(1, 1);
        public int Waiters;
    }

    private readonly object _tableLock = new();
    private readonly Dictionary<GateKey, Entry> _entries = new();

    internal int ActiveKeyCount
    {
        get
        {
            lock (_tableLock)
                return _entries.Count;
        }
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

        var acquired = false;
        try
        {
            await entry.Semaphore.WaitAsync(ct);
            acquired = true;
            return await action(ct);
        }
        finally
        {
            if (acquired)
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
}
