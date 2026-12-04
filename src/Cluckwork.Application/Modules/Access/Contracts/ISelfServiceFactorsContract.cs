namespace Cluckwork.Application.Modules.Access.Contracts;

public interface ISelfServiceFactorsContract
{
    // Null when the user was not enrolled, so no session changed.
    // credentialEpoch is the acting token's claim; keepLastFactor refuses an
    // Owner with no passkey before the grant is spent and under the lock.
    Task<Result<TokenPair?>> TurnOffTwoFactorAsync(
        Guid accountId, Guid userId, int credentialEpoch, string? stepUpToken, bool keepLastFactor, CancellationToken ct);

    // #1277 — the caller's own enrolment. Start and regenerate spend a
    // step-up grant: a password-only grant can only come from an unenrolled
    // user, because an enrolled user's step-up needs a code, and a grant dies
    // with the stamp an enrolment rotates. credentialEpoch is the acting
    // token's claim.
    Task<TwoFactorStatus> GetTwoFactorStatusAsync(Guid accountId, Guid userId, CancellationToken ct);

    Task<Result<EnrolmentStart>> StartTwoFactorEnrolmentAsync(
        Guid accountId, Guid userId, int credentialEpoch, string? stepUpToken, CancellationToken ct);

    Task<Result<EnrolmentConfirmation>> ConfirmTwoFactorEnrolmentAsync(
        Guid accountId, Guid userId, string? code, CancellationToken ct);

    Task<Result<IReadOnlyList<string>>> RegenerateRecoveryCodesAsync(
        Guid accountId, Guid userId, int credentialEpoch, string? stepUpToken, CancellationToken ct);

    // #1284 — the caller's own passkeys (IPasskeyService says what each
    // does). Register and remove spend a step-up grant first; credentialEpoch
    // is the acting token's claim.
    // requestHost is the request's host without its port.
    Task<Result<PasskeyCeremonyStart>> StartPasskeyRegistrationAsync(
        Guid accountId, Guid userId, string requestHost, CancellationToken ct);

    Task<Result<PasskeyRegistration>> RegisterPasskeyAsync(
        Guid accountId, Guid userId, int credentialEpoch, string? stepUpToken,
        Guid ceremony, string credentialJson, string name, string requestHost, CancellationToken ct);

    Task<PasskeyList> ListPasskeysAsync(Guid accountId, Guid userId, string requestHost, CancellationToken ct);

    Task<Result> RenamePasskeyAsync(Guid accountId, Guid userId, byte[] credentialId, string name, CancellationToken ct);

    Task<Result<TokenPair>> RemovePasskeyAsync(
        Guid accountId, Guid userId, int credentialEpoch, string? stepUpToken, byte[] credentialId, bool keepLastFactor, CancellationToken ct);
}
