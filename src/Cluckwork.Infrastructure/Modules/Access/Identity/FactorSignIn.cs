using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Domain.Common;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using System.Diagnostics;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

// A sign-in finish owns its transaction outside IdempotentUnit so a refusal commits failed attempts and spent ceremonies.
internal sealed class FactorSignIn(
    AppDbContext db,
    IPasskeyCredentials passkeys,
    SecondFactorVerifier factorVerifier,
    AuthSecurityEventLogger securityEvents,
    IOptions<JwtOptions> jwtOptions,
    TimeProvider timeProvider,
    SignInTransaction transaction,
    FarmSignInLookup farms)
{
    public async Task<Result<TokenPair>> CompleteSecondFactorLoginAsync(
        string challenge, SecondFactorInput input, CancellationToken ct = default)
    {
        var result = await CompleteSecondFactorCoreAsync(challenge, input, ct);
        // Decision 19: a refused passkey answer logs Auth.PasskeyFailed once,
        // here, whatever refused it.
        if (result.IsFailure && input is SecondFactorInput.Passkey) securityEvents.PasskeyFailed();
        return result;
    }

    private async Task<Result<TokenPair>> CompleteSecondFactorCoreAsync(
        string challenge, SecondFactorInput input, CancellationToken ct)
    {
        // Parsed before anything digests it; a malformed code is refused,
        // uncharged, after the challenge, so on a dead challenge it gets the 401.
        var code = input is SecondFactorInput.Code raw && SecondFactorCode.TryParse(raw.Raw, out var parsed)
            ? new FactorProof.Code(parsed)
            : null;
        if (ReadChallenge(challenge) is not { } claims) return Result.Failure<TokenPair>(LogExpiredChallenge());
        if (input is SecondFactorInput.Code && code is null) return Result.Failure<TokenPair>(SecondFactorErrors.Incorrect);

        // #579: the read refresh uses. Suspension also bumps the epoch, so one
        // that lands after this read leaves the minted token inert.
        var account = await AccountStateAsync(claims.AccountId, ct);
        if (account is null) return Result.Failure<TokenPair>(LogExpiredChallenge());
        if (!account.Value.IsActive) return Result.Failure<TokenPair>(SecondFactorErrors.FarmSuspended);

        var result = await transaction.SignInOwnedAsync(async token =>
        {
            // Record 1282 decision 3: the ceremony is consumed by the owned
            // transaction's first statement, so every refusal after it spends it.
            FactorProof proof = (input, code) switch
            {
                (SecondFactorInput.Passkey passkey, _) => new FactorProof.Passkey(
                    await passkeys.ConsumeAsync(passkey.Ceremony, CeremonyPurpose.SecondStep, claims.UserId, token),
                    passkey.CredentialJson, ExpectedCredentialId: null, passkey.RequestHost),
                (_, { } parsedCode) => parsedCode,
                _ => throw new UnreachableException(),
            };
            var outcome = await factorVerifier.VerifyAsync(claims.AccountId, claims.UserId, proof, claims.Binding, token);
            return outcome is FactorOutcome.Accepted accepted
                ? Result.Success(new AcceptedSignIn<NoPayload>(claims.AccountId, claims.UserId, accepted, default))
                : Result.Failure<AcceptedSignIn<NoPayload>>(Refusal(outcome, proof));
        }, ct);
        return result.IsSuccess ? Result.Success(result.Value.Tokens) : Result.Failure<TokenPair>(result.Error);
    }

    // Decision 3: reads the challenge to learn the user, without spending it,
    // and refuses a challenge the code step would refuse a passkey for.
    public async Task<Result<PasskeyCeremonyStart>> StartSecondFactorPasskeyAsync(
        string? challenge, string requestHost, CancellationToken ct = default)
    {
        if (ReadChallenge(challenge) is { } claims
            && await db.Users.AsNoTracking().SingleOrDefaultAsync(u => u.Id == claims.UserId && u.AccountId == claims.AccountId, ct) is { } user
            && TwoFactorCredentials.Admits(user, claims.Binding, FactorKind.Passkey))
            return Result.Success(await passkeys.StartBoundAsync(user, CeremonyPurpose.SecondStep, requestHost, ct));
        return Result.Failure<PasskeyCeremonyStart>(LogExpiredChallenge());
    }

    private ChallengeClaims? ReadChallenge(string? challenge) =>
        SecondFactorChallenge.Read(challenge, jwtOptions.Value, timeProvider.GetUtcNow());

    // Whether the farm is active, and its code, which a passkey sign-in hands
    // back. Null when the farm is gone.
    private async Task<(bool IsActive, string Slug)?> AccountStateAsync(Guid accountId, CancellationToken ct) =>
        await db.Accounts.IgnoreQueryFilters()
            .Where(account => account.Id == accountId)
            .Select(account => new { account.IsActive, account.Slug })
            .FirstOrDefaultAsync(ct) is { } row
            ? (row.IsActive, row.Slug)
            : null;
    // The code step hands back nothing beside the tokens.
    private readonly record struct NoPayload;

    // The code step's answer for each refusal; a refused passkey is
    // Auth.PasskeyRefused, never a code's answer.
    private Error Refusal(FactorOutcome outcome, FactorProof proof) => (outcome, proof) switch
    {
        (FactorOutcome.Superseded, _) => LogExpiredChallenge(),
        (FactorOutcome.Rejected, FactorProof.Passkey) => SecondFactorErrors.PasskeyRefused,
        (FactorOutcome.Rejected, FactorProof.Code) => SecondFactorErrors.Incorrect,
        (FactorOutcome.Unavailable, _) => SecondFactorErrors.KeyUnavailable,
        (FactorOutcome.Throttled throttled, _) => new RetryLaterError(throttled.RetryAfter),
        _ => throw new UnreachableException($"{outcome.GetType().Name} is not a refusal."),
    };

    private Error LogExpiredChallenge()
    {
        securityEvents.SecondFactorChallengeExpired();
        return SecondFactorErrors.ChallengeExpired;
    }

    public Task<PasskeyCeremonyStart> StartPasskeySignInAsync(string requestHost, CancellationToken ct = default) =>
        passkeys.StartSignInAsync(requestHost, ct);

    public async Task<Result<PasskeySignIn>> PasskeyLoginAsync(
        Guid ceremony, string credentialJson, string? farmCode, string requestHost, CancellationToken ct = default)
    {
        var result = await PasskeyLoginCoreAsync(ceremony, credentialJson, farmCode, requestHost, ct);
        // Decision 19: the one exit that logs a passkey sign-in, accepted or refused.
        if (result.IsFailure)
        {
            securityEvents.PasskeyFailed();
            return Result.Failure<PasskeySignIn>(result.Error);
        }
        securityEvents.PasskeySignIn(result.Value.UserId);
        return Result.Success(new PasskeySignIn(result.Value.Tokens, result.Value.Payload));
    }

    // The payload is the signed-in farm's code, as stored.
    private async Task<Result<SignedIn<string>>> PasskeyLoginCoreAsync(
        Guid ceremony, string credentialJson, string? farmCode, string requestHost, CancellationToken ct)
    {
        // Decision 11: a typed farm code is resolved first, so an unknown one is
        // refused before the ceremony is consumed; the passkey's own farm must
        // match a known one.
        Guid? farmAccountId = null;
        if (!string.IsNullOrWhiteSpace(farmCode))
        {
            if (await farms.ResolveFarmCodeAsync(farmCode, ct) is not { } farm)
                return Result.Failure<SignedIn<string>>(SecondFactorErrors.PasskeyRefused);
            farmAccountId = farm.AccountId;
        }

        return await transaction.SignInOwnedAsync(async token =>
        {
            // Step 0, before any other check, so a ceremony is good for one attempt.
            var consumed = await passkeys.ConsumeAsync(ceremony, CeremonyPurpose.SignIn, userId: null, token);
            // Steps 1 and 2: no signature is checked for an unknown credential
            // or another farm's passkey.
            if (consumed is null
                || await passkeys.FindOwnerAsync(credentialJson, token) is not { } owner
                || (farmAccountId is { } farm && farm != owner.AccountId))
                return Result.Failure<AcceptedSignIn<string>>(SecondFactorErrors.PasskeyRefused);

            // Step 3, the read the code step makes. It also reads the farm's
            // code, which the SPA remembers after a sign-in with a blank one.
            if (await AccountStateAsync(owner.AccountId, token) is not { } account)
                return Result.Failure<AcceptedSignIn<string>>(SecondFactorErrors.PasskeyRefused);
            if (!account.IsActive)
                return Result.Failure<AcceptedSignIn<string>>(SecondFactorErrors.FarmSuspended);

            // Step 4: the binding read without a lock, as the password step
            // reads it, then the code step's checks under the lock.
            var row = await db.Users.AsNoTracking()
                .Where(u => u.Id == owner.UserId && u.AccountId == owner.AccountId)
                .Select(u => new { u.CredentialEpoch, u.SecurityStamp, u.SecondFactorSignIns })
                .SingleOrDefaultAsync(token);
            if (row is null) return Result.Failure<AcceptedSignIn<string>>(SecondFactorErrors.PasskeyRefused);
            var outcome = await factorVerifier.VerifyAsync(owner.AccountId, owner.UserId,
                new FactorProof.Passkey(consumed, credentialJson, owner.CredentialId, requestHost),
                new ProofBinding(row.CredentialEpoch, ProofBinding.HashStamp(row.SecurityStamp), row.SecondFactorSignIns), token);
            return outcome is FactorOutcome.Accepted accepted
                ? Result.Success(new AcceptedSignIn<string>(owner.AccountId, owner.UserId, accepted, account.Slug))
                : Result.Failure<AcceptedSignIn<string>>(SecondFactorErrors.PasskeyRefused);
        }, ct);
    }
}
