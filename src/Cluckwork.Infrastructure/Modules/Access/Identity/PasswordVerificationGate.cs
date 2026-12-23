using System.Buffers.Binary;
using System.Security.Cryptography;
using System.Text;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

// #1626: fixed-size striped in-process serialization gate for password
// verification across login, step-up, and change-password.
//
// Keyed on (accountId, normalizedEmail) BEFORE touching Postgres on login, so
// existing and missing emails take the same stripe discipline and serialize
// identically on parallel bursts (closing timing enumeration) without holding
// any database connection or transaction across PBKDF2 (closing pool exhaustion).
// Step-up and change-password resolve NormalizedEmail via a <1 ms untracked
// read before entering the gate so mixed-route bursts for the same user hit
// the exact same stripe (falling back to (accountId, userId) only when null).
//
// #271 single-serving-instance inventory: this gate is process-local state;
// scaling beyond one serving API replica requires moving it to a shared store.
internal sealed class PasswordVerificationGate
{
    internal const int StripeCount = 512;

    private readonly SemaphoreSlim[] stripes =
        [.. Enumerable.Range(0, StripeCount).Select(_ => new SemaphoreSlim(1, 1))];

    internal static int StripeIndexForEmail(Guid accountId, string normalizedEmail) =>
        StripeIndex($"{accountId:N}\0{normalizedEmail}");

    internal static int StripeIndexForUserId(Guid accountId, Guid userId) =>
        StripeIndex($"{accountId:N}\0id:{userId:N}");

    internal Task<T> RunForEmailAsync<T>(
        Guid accountId, string normalizedEmail, Func<CancellationToken, Task<T>> action, CancellationToken ct) =>
        RunOnStripeAsync(StripeIndexForEmail(accountId, normalizedEmail), action, ct);

    internal Task<T> RunForUserIdAsync<T>(
        Guid accountId, Guid userId, Func<CancellationToken, Task<T>> action, CancellationToken ct) =>
        RunOnStripeAsync(StripeIndexForUserId(accountId, userId), action, ct);

    private async Task<T> RunOnStripeAsync<T>(
        int stripeIndex, Func<CancellationToken, Task<T>> action, CancellationToken ct)
    {
        var stripe = stripes[stripeIndex];
        await stripe.WaitAsync(ct);
        try
        {
            return await action(ct);
        }
        finally
        {
            stripe.Release();
        }
    }

    private static int StripeIndex(string key)
    {
        Span<byte> hash = stackalloc byte[SHA256.HashSizeInBytes];
        SHA256.HashData(Encoding.UTF8.GetBytes(key), hash);
        return (int)(BinaryPrimitives.ReadUInt32LittleEndian(hash) & (StripeCount - 1));
    }
}
