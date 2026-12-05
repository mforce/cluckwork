using Cluckwork.Application.Common;
using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Access.Users;
using Cluckwork.Domain.Common;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

// #1274 decision 11, #1443 (record 1282 decision 9): the second-factor half of
// step-up and change-password. One sequence for both routes: parse the code if
// given, capture the user's binding before the owned transaction, consume a
// StepUp ceremony as that transaction's first statement, verify, record passkey
// use, commit refused outcomes too, and answer 400/429.
internal sealed class SecondFactorProof(
    AppDbContext db,
    SecondFactorVerifier factorVerifier,
    IPasskeyCredentials passkeys,
    AuthSecurityEventLogger securityEvents)
{
    // onAccepted does the route's writes and returns its value, or a failure
    // that rolls the whole unit back. The unit commits after it, and after a
    // refused proof too, so a client that hangs up cannot roll a charge or a
    // consumed ceremony back. commitFailed maps a failed commit to an answer;
    // without it the failure propagates.
    internal async Task<Result<T>> ProveAsync<T>(
        Guid accountId, ApplicationUser user, SecondFactorInput input,
        Func<FactorOutcome.Accepted, CancellationToken, Task<Result<T>>> onAccepted,
        Func<Exception, Error>? commitFailed, CancellationToken ct)
    {
        FactorProof? parsedCode = null;
        if (input is SecondFactorInput.Code(var raw))
        {
            // A user with no authenticator app cannot prove a code, and the SPA
            // sends an empty field as no code.
            if (!TwoFactorCredentials.SecondFactorsOf(user).Contains(SecondFactorKinds.Authenticator)
                || string.IsNullOrWhiteSpace(raw))
                return Result.Failure<T>(SecondFactorErrors.Required);
            if (!SecondFactorCode.TryParse(raw, out var parsed))
                return Result.Failure<T>(SecondFactorErrors.Incorrect);
            parsedCode = new FactorProof.Code(parsed);
        }

        var binding = await BindAsync(user, ct);
        return await AmbientTransaction.RunOwnedAsync(db.Database, async (transaction, token) =>
        {
            // Record 1282 decision 3: the ceremony is consumed by the owned
            // transaction's first statement, so every refusal after it spends it.
            FactorProof proof = input is SecondFactorInput.Passkey passkey
                ? new FactorProof.Passkey(
                    await passkeys.ConsumeAsync(passkey.Ceremony, CeremonyPurpose.StepUp, user.Id, token),
                    passkey.CredentialJson, ExpectedCredentialId: null, passkey.RequestHost)
                : parsedCode!;

            var outcome = await factorVerifier.VerifyAsync(accountId, user.Id, proof, binding, token);
            Result<T> result;
            if (outcome is FactorOutcome.Accepted accepted)
            {
                if (accepted.Passkey is { } used)
                    await passkeys.RecordUseAsync(used, accountId, user.Id, token);
                result = await onAccepted(accepted, token);
                if (result.IsFailure) return result;
            }
            else if (proof is FactorProof.Passkey)
            {
                result = Result.Failure<T>(SecondFactorErrors.PasskeyRefused);
            }
            else
            {
                result = Result.Failure<T>(SecondFactorErrors.ForPrivilegedAction(outcome));
            }

            try
            {
                await transaction.CommitAsync(CancellationToken.None);
            }
            catch (Exception ex) when (commitFailed is not null)
            {
                return Result.Failure<T>(commitFailed(ex));
            }

            // Maintainer, 2026-11-30: Auth.PasskeyFailed is written once here
            // when the passkey step refused the proof — never for a wrong
            // current password or a weak new password. This differs from
            // CompleteSecondFactorLoginAsync on purpose.
            if (proof is FactorProof.Passkey && outcome is not FactorOutcome.Accepted)
                securityEvents.PasskeyFailed();

            return result;
        }, ct);
    }

    // Decision 19: an accepted recovery code is audited with the codes left.
    internal static Task WriteRecoveryCodeUsedAsync(
        IAuditWriter audit, Guid userId, FactorOutcome.Accepted accepted, CancellationToken ct) =>
        accepted.RecoveryCodesLeft is { } remaining
            ? audit.WriteAsync(AuditActions.UserRecoveryCodeUsed, "User", userId,
                reason: null, details: new { remaining }, ct: ct)
            : Task.CompletedTask;

    // The epoch and stamp the password check read: the entry's original
    // values. A successful rehash save advanced the stamp, never the epoch; a
    // failed one advanced neither and leaves the user Modified, which the
    // user-row lock refuses, so it is reloaded. A writer that moved the row
    // meanwhile then fails the binding, and VerifyAsync answers Superseded.
    private async Task<ProofBinding> BindAsync(ApplicationUser user, CancellationToken ct)
    {
        var entry = db.Entry(user);
        var binding = new ProofBinding(
            entry.Property(u => u.CredentialEpoch).OriginalValue,
            ProofBinding.HashStamp(entry.Property(u => u.SecurityStamp).OriginalValue),
            SignIns: null);
        if (entry.State == EntityState.Modified)
            await entry.ReloadAsync(ct);
        return binding;
    }
}

public static class StepUpAndPasswordChangeRegistration
{
    // Plain type mappings, never factory delegates, so the MCP secondary-scope
    // walk follows every dependency.
    public static IServiceCollection AddStepUpAndPasswordChange(this IServiceCollection services)
    {
        services.AddScoped<StepUpGrantToken>();
        services.AddScoped<SecondFactorProof>();
        services.AddScoped<IStepUpGrantService, StepUpGrantService>();
        services.AddScoped<IPasswordChangeService, PasswordChangeService>();
        return services;
    }
}
