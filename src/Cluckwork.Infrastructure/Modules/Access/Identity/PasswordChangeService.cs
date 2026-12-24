using System.Diagnostics;
using Cluckwork.Application.Common;
using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Access.Users;
using Cluckwork.Domain.Common;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

internal sealed class PasswordChangeService(
    PasswordVerificationService passwordVerification,
    UserManager<ApplicationUser> userManager,
    AppDbContext db,
    SecondFactorProof secondFactorProof,
    UserSessionControl sessions,
    IAuditWriter audit) : IPasswordChangeService
{
    // On the owned HTTP path (the route is ResponseNotCacheable, so HTTP
    // requests take the owned single-attempt path, #269), current-password
    // PBKDF2 verification and weak-hash upgrade calculation run outside any DB
    // transaction. Two supported exceptions remain (#1626): an accepted
    // unenrolled change validates and hashes the new password inside the short
    // UserRowLock transaction (ApplyPasswordChangeAsync), and a direct
    // in-process unenrolled caller that already owns an AmbientTransaction
    // joins that transaction across the call
    // (SecondFactorProofTests.AnUnenrolledChangePassword_JoinsACallersTransaction_AndRollsBackWithIt).
    public async Task<Result<TokenPair>> ChangeOwnPasswordAsync(
        Guid accountId, Guid userId, string currentPassword, string newPassword, string? code,
        SecondFactorInput.Passkey? passkey, CancellationToken ct = default)
    {
        if (passkey is not null && !string.IsNullOrWhiteSpace(code))
            throw new ArgumentException("Send either a code or a passkey, not both.", nameof(passkey));

        var outcome = await passwordVerification.VerifyByUserIdAsync<PasswordStepOutcome<Result<TokenPair>>>(
            accountId,
            userId,
            currentPassword,
            joinAmbientTransaction: true,
            async (context, token) =>
            {
                var user = context.User;
                var weak = await ValidateNewPasswordAsync(user, newPassword);
                if (weak is not null)
                {
                    await context.PersistRehashIfNeededAsync();
                    return context.ReadOnly<PasswordStepOutcome<Result<TokenPair>>>(
                        new PasswordStepOutcome<Result<TokenPair>>.Completed(Result.Failure<TokenPair>(weak)));
                }

                if (passkey is not null || TwoFactorCredentials.SecondFactorsOf(user).Count > 0)
                {
                    await context.PersistRehashIfNeededAsync();
                    return context.ReadOnly<PasswordStepOutcome<Result<TokenPair>>>(
                        new PasswordStepOutcome<Result<TokenPair>>.NeedsSecondFactor(user));
                }

                var result = await ApplyPasswordChangeAsync(user, newPassword, accepted: null, token);
                PasswordStepOutcome<Result<TokenPair>> completed = new PasswordStepOutcome<Result<TokenPair>>.Completed(result);
                return result.IsSuccess ? context.Written(completed) : context.ReadOnly(completed);
            },
            () => new PasswordStepOutcome<Result<TokenPair>>.Completed(Result.Failure<TokenPair>(PasswordVerificationService.Incorrect)),
            ct);

        return outcome switch
        {
            PasswordStepOutcome<Result<TokenPair>>.Completed(var result) => result,
            PasswordStepOutcome<Result<TokenPair>>.NeedsSecondFactor(var user) =>
                await ChangeEnrolledPasswordAsync(accountId, user, newPassword, code, passkey, ct),
            _ => throw new UnreachableException(),
        };
    }

    private async Task<Error?> ValidateNewPasswordAsync(ApplicationUser user, string newPassword)
    {
        var weak = new List<IdentityError>();
        foreach (var validator in userManager.PasswordValidators)
            weak.AddRange((await validator.ValidateAsync(userManager, user, newPassword)).Errors);
        return weak.Count > 0
            ? Error.Validation("Users.PasswordRejected", IdentityErrors.Describe(IdentityResult.Failed([.. weak])))
            : null;
    }

    // #1274 decision 11, #1443 (record 1282 decision 9): a user with the app
    // or a passkey proves the current password and a code or passkey, in that
    // order, and only an accepted proof writes the hash. Outside IdempotentUnit,
    // so a refused outcome's charge or consumed ceremony stands; a commit fault
    // propagates as 500 with no pair (maintainer, 2026-10-21).
    private Task<Result<TokenPair>> ChangeEnrolledPasswordAsync(
        Guid accountId, ApplicationUser user, string newPassword, string? code,
        SecondFactorInput.Passkey? passkey, CancellationToken ct)
    {
        SecondFactorInput input = passkey is not null ? passkey : new SecondFactorInput.Code(code);
        return secondFactorProof.ProveAsync(accountId, user, input,
            (accepted, token) => ApplyPasswordChangeAsync(user, newPassword, accepted, token),
            commitFailed: null, ct);
    }

    private async Task<Result<TokenPair>> ApplyPasswordChangeAsync(
        ApplicationUser user, string newPassword, FactorOutcome.Accepted? accepted, CancellationToken token)
    {
        user.PasswordHash = userManager.PasswordHasher.HashPassword(user, newPassword);
        user.AccessFailedCount = 0;
        MarkPasswordChanged(user);
        var changed = await userManager.UpdateSecurityStampAsync(user);
        if (!changed.Succeeded)
            return Result.Failure<TokenPair>(Error.Validation("Users.PasswordRejected", IdentityErrors.Describe(changed)));
        return Result.Success(await CompletePasswordChangeAsync(user, accepted, token));
    }

    private static void MarkPasswordChanged(ApplicationUser user)
    {
        user.MustChangePassword = false;
        user.CredentialEpoch++;
    }

    // The writes every accepted change shares, and the fresh pair; the caller
    // commits. accepted is the code or passkey an enrolled user proved, null otherwise.
    private async Task<TokenPair> CompletePasswordChangeAsync(
        ApplicationUser user, FactorOutcome.Accepted? accepted, CancellationToken token)
    {
        // Every session dies (other devices are signed out), then this caller gets
        // a fresh pair so the device that made the change stays signed in.
        // Decision 8: an enrolled user's pair proves both factors, so its
        // lineage starts now.
        var pair = await sessions.ReissueActingSessionAsync(user, markSignedIn: accepted is not null, token);
        await audit.WriteAsync(AuditActions.UserPasswordChanged, "User", user.Id,
            reason: null, details: null, ct: token);
        if (accepted is not null)
            await SecondFactorProof.WriteRecoveryCodeUsedAsync(audit, user.Id, accepted, token);
        await db.SaveChangesAsync(token);
        return pair;
    }
}
