using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Access.Users;
using Cluckwork.Domain.Common;
using Microsoft.Extensions.Options;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

public sealed class SelfServiceFactorsContract(
    IUserFactorManagementService factors,
    IPasskeyService passkeys,
    IStepUpGrantService stepUp,
    IOptions<PasskeyOptions> passkeyOrigins) : ISelfServiceFactorsContract
{
    // #1274 decision 8, #1443: an Owner keeps at least one factor while
    // RequireForOwners is on. The untracked read refuses before the grant is
    // spent; UserFactorManagementService.TurnOffTwoFactorAsync and
    // PasskeyService.RemovePasskeyAsync re-check under the user-row lock.
    public Task<Result<TokenPair?>> TurnOffTwoFactorAsync(
        Guid accountId, Guid userId, int credentialEpoch, string? stepUpToken, bool keepLastFactor, CancellationToken ct) =>
        WithLastFactorGuardAsync(accountId, userId, stepUpToken, keepLastFactor: keepLastFactor,
            status => TwoFactorCredentials.TurnOffLeavesNoFactor(hasPasskey: status.Passkeys > 0),
            SecondFactorErrors.OwnerCannotTurnOff,
            () => factors.TurnOffTwoFactorAsync(accountId, userId, credentialEpoch, keepLastFactor: keepLastFactor, ct), ct);

    public Task<TwoFactorStatus> GetTwoFactorStatusAsync(Guid accountId, Guid userId, CancellationToken ct) =>
        factors.GetTwoFactorStatusAsync(accountId, userId, ct);

    public Task<Result<EnrolmentStart>> StartTwoFactorEnrolmentAsync(
        Guid accountId, Guid userId, int credentialEpoch, string? stepUpToken, CancellationToken ct) =>
        stepUp.WithGrantAsync(accountId, userId, stepUpToken,
            () => factors.StartTwoFactorEnrolmentAsync(accountId, userId, credentialEpoch, ct), ct);

    public Task<Result<EnrolmentConfirmation>> ConfirmTwoFactorEnrolmentAsync(
        Guid accountId, Guid userId, string? code, CancellationToken ct) =>
        factors.ConfirmTwoFactorEnrolmentAsync(accountId, userId, code, ct);

    public Task<Result<IReadOnlyList<string>>> RegenerateRecoveryCodesAsync(
        Guid accountId, Guid userId, int credentialEpoch, string? stepUpToken, CancellationToken ct) =>
        stepUp.WithGrantAsync(accountId, userId, stepUpToken,
            () => factors.RegenerateRecoveryCodesAsync(accountId, userId, credentialEpoch, ct), ct);

    public Task<Result<PasskeyCeremonyStart>> StartPasskeyRegistrationAsync(
        Guid accountId, Guid userId, string requestHost, CancellationToken ct) =>
        passkeyOrigins.Value.WhenPasskeysOnAsync(requestHost,
            async () => Result.Success(await passkeys.StartPasskeyRegistrationAsync(accountId, userId, requestHost, ct)));

    // Decision 15: the grant is spent at the finish, before the transaction.
    public Task<Result<PasskeyRegistration>> RegisterPasskeyAsync(
        Guid accountId, Guid userId, int credentialEpoch, string? stepUpToken,
        Guid ceremony, string credentialJson, string name, string requestHost, CancellationToken ct) =>
        passkeyOrigins.Value.WhenPasskeysOnAsync(requestHost, () => stepUp.WithGrantAsync(accountId, userId, stepUpToken,
            () => passkeys.RegisterPasskeyAsync(accountId, userId, credentialEpoch, ceremony, credentialJson, name, requestHost, ct), ct));

    // Enabled: this host runs passkey ceremonies. The list itself works while off.
    public async Task<PasskeyList> ListPasskeysAsync(Guid accountId, Guid userId, string requestHost, CancellationToken ct) =>
        new(passkeyOrigins.Value.IsOnFor(requestHost), await passkeys.ListPasskeysAsync(accountId, userId, ct));

    public Task<Result> RenamePasskeyAsync(
        Guid accountId, Guid userId, byte[] credentialId, string name, CancellationToken ct) =>
        passkeys.RenamePasskeyAsync(accountId, userId, credentialId, name, ct);

    public Task<Result<TokenPair>> RemovePasskeyAsync(
        Guid accountId, Guid userId, int credentialEpoch, string? stepUpToken, byte[] credentialId, bool keepLastFactor, CancellationToken ct) =>
        WithLastFactorGuardAsync(accountId, userId, stepUpToken, keepLastFactor: keepLastFactor,
            status => TwoFactorCredentials.PasskeyRemovalLeavesNoFactor(hasAuthenticator: status.Enabled, passkeyCount: status.Passkeys),
            SecondFactorErrors.LastFactor,
            () => passkeys.RemovePasskeyAsync(accountId, userId, credentialEpoch, credentialId, keepLastFactor: keepLastFactor, ct), ct);

    private async Task<Result<T>> WithLastFactorGuardAsync<T>(
        Guid accountId, Guid userId, string? stepUpToken, bool keepLastFactor,
        Func<TwoFactorStatus, bool> leavesNoFactor, Error refusal,
        Func<Task<Result<T>>> work, CancellationToken ct)
    {
        if (keepLastFactor && leavesNoFactor(await factors.GetTwoFactorStatusAsync(accountId, userId, ct)))
            return Result.Failure<T>(refusal);
        return await stepUp.WithGrantAsync(accountId, userId, stepUpToken, work, ct);
    }
}
