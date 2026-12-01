using Microsoft.EntityFrameworkCore;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

public sealed partial class IdentityProvider
{
    // #269 — "did the save I just attempted actually commit?", answered by the
    // one piece of evidence that cannot belong to anybody else: the hash of a
    // 256-bit value THIS attempt generated moments ago and has not yet handed to
    // a single caller. No other request, and no competing consumer of the same
    // refresh token, can have written this row — they mint their own random
    // token. So its presence is proof the attempt's transaction became durable,
    // and its absence is proof nothing of ours did (EF's save is one transaction:
    // the rotation UPDATE and the INSERT land together or not at all).
    //
    // Fails CLOSED by construction: the caller rethrows unless this returns true,
    // so a probe that cannot reach the database reports the original error and
    // the client retries — never a session invented from a failed read.
    private Task<bool> MintedTokenIsDurableAsync(string mintedHash) =>
        // AnyAsync compiles to SELECT EXISTS (...) — a scalar. It therefore reads
        // the DATABASE and can never be answered from the change tracker's own
        // still-Added copy of the very row it is asking about, which a
        // FirstOrDefaultAsync could be via identity resolution.
        //
        // CancellationToken.None deliberately: a client that has already
        // disconnected must not leave a live token stranded, and this call is
        // what decides whether one was minted. Same reasoning as
        // IdempotencyMiddleware's post-failure claim probe.
        db.RefreshTokens.AnyAsync(t => t.TokenHash == mintedHash, CancellationToken.None);

    // The save threw, so EF still tracks these as Added/Modified even though the
    // database has already accepted them. Detach exactly the entities this call
    // touched, so any later SaveChanges cannot re-flush an already-durable row
    // (a duplicate key or a phantom concurrency conflict, attributed to us).
    //
    // Per-entity, never db.ChangeTracker.Clear(): on the owned/CLI path this same
    // AppDbContext can be shared by a longer-lived caller holding its own pending
    // writes, and clearing drops them silently (the regression that broke
    // SimulationDataSeeder — see SingleAttemptExecution). This is the same
    // surgical detach IdempotencyMiddleware.TryClaimOrInspectAsync uses.
    private void DetachCommitted(params object[] entities)
    {
        foreach (var entity in entities)
            db.Entry(entity).State = EntityState.Detached;
    }
}
