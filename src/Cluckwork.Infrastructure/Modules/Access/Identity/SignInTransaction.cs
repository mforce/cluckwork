using Cluckwork.Application.Common;
using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Domain.Common;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

// A proof the owned transaction accepted, for the user it names, and what
// the finish hands back beside the tokens.
internal sealed record AcceptedSignIn<T>(Guid AccountId, Guid UserId, FactorOutcome.Accepted Proof, T Payload)
{
    public override string ToString() => "[redacted]";
}

// A committed sign-in: the tokens, the user and the finish's payload.
internal sealed record SignedIn<T>(TokenPair Tokens, Guid UserId, T Payload)
{
    public override string ToString() => "[redacted]";
}

internal sealed class SignInTransaction(
    AppDbContext db,
    UserManager<ApplicationUser> userManager,
    TenantContext tenant,
    CurrentUserContext currentUser,
    IAuditWriter audit,
    IPasskeyCredentials passkeys,
    UserSessionControl sessions,
    TimeProvider timeProvider)
{
    // The owned transaction a sign-in finish runs in. Outside IdempotentUnit,
    // so a refused outcome's charge and a consumed ceremony commit, and never in
    // a caller's transaction, which could roll them back (C1). It runs once: a
    // replay after a lost commit would find the challenge or ceremony spent
    // (G3.14).
    internal async Task<Result<SignedIn<T>>> SignInOwnedAsync<T>(
        Func<CancellationToken, Task<Result<AcceptedSignIn<T>>>> prove, CancellationToken ct)
    {
        var (rawToken, tokenHash) = UserSessionControl.GenerateRefreshToken();
        SignedIn<T>? delivered = null;
        try
        {
            return await AmbientTransaction.RunOwnedAsync(db.Database, async (transaction, token) =>
            {
                var proof = await prove(token);
                if (proof.IsFailure)
                {
                    // A refused outcome's charge stands even if the client has
                    // gone: a cancelled commit would roll it back.
                    await transaction.CommitAsync(CancellationToken.None);
                    return Result.Failure<SignedIn<T>>(proof.Error);
                }

                // Decision 19: a superseded or refused attempt leaves the tenant
                // and the actor unresolved, so it can write no audit row.
                var (accountId, userId, accepted, payload) = proof.Value;
                var user = await db.Users.SingleAsync(u => u.Id == userId && u.AccountId == accountId, token);
                var roles = await userManager.GetRolesAsync(user);
                tenant.Resolve(user.AccountId);
                currentUser.Resolve(user.Id, user.Email ?? string.Empty, [.. roles]);
                await SecondFactorProof.WriteRecoveryCodeUsedAsync(audit, user.Id, accepted, token);
                if (accepted.Passkey is { } used)
                    await passkeys.RecordUseAsync(used, accountId, userId, token);

                db.RefreshTokens.Add(sessions.NewToken(user, tokenHash, signedInAt: timeProvider.GetUtcNow()));
                await db.SaveChangesAsync(token);
                delivered = new SignedIn<T>(sessions.CreateTokenPair(user, [.. roles], rawToken), userId, payload);
                await transaction.CommitAsync(token);
                return Result.Success(delivered);
            }, ct);
        }
        catch (Exception)
        {
            // #269: the commit may have landed with its acknowledgement lost. The
            // refresh row this attempt minted proves the whole unit committed;
            // fails closed when the probe cannot tell.
            if (delivered is null || !await sessions.MintedTokenIsDurableAsync(tokenHash)) throw;
            return Result.Success(delivered);
        }
    }
}
