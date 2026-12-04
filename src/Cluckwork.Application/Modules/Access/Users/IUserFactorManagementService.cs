using Cluckwork.Application.Modules.Access.Contracts;

namespace Cluckwork.Application.Modules.Access.Users;

public interface IUserFactorManagementService
{
    // #1280 — the caller turns their own two-factor off, after step-up. For an
    // enrolled user it ends every other session and connected app, writes
    // User.TwoFactorDisabled and returns the acting session's fresh pair; for
    // anyone else it ends a started enrolment, if any, and returns null.
    // credentialEpoch is the acting token's: a session superseded or disabled
    // since it authenticated gets Auth.CredentialsSuperseded and changes nothing.
    Task<Result<TokenPair?>> TurnOffTwoFactorAsync(
        Guid accountId, Guid userId, int credentialEpoch, bool keepLastFactor, CancellationToken ct = default);

    // #1277 — the caller's own enrolment (#1274 "Enrolling and replacing a
    // key"). Start and regenerate run after step-up: credentialEpoch is the
    // acting token's, compared under the user-row lock as turn-off does, so a
    // session superseded while the request waited gets
    // Auth.CredentialsSuperseded and nothing. Confirm needs no grant, because
    // the new key's code is the proof; it ends every other session and
    // connected app and returns the acting session's fresh pair.
    Task<TwoFactorStatus> GetTwoFactorStatusAsync(Guid accountId, Guid userId, CancellationToken ct = default);

    Task<Result<EnrolmentStart>> StartTwoFactorEnrolmentAsync(
        Guid accountId, Guid userId, int credentialEpoch, CancellationToken ct = default);

    Task<Result<EnrolmentConfirmation>> ConfirmTwoFactorEnrolmentAsync(
        Guid accountId, Guid userId, string? code, CancellationToken ct = default);

    Task<Result<IReadOnlyList<string>>> RegenerateRecoveryCodesAsync(
        Guid accountId, Guid userId, int credentialEpoch, CancellationToken ct = default);

    // #1284 (record 1282) — the caller's own passkeys. requestHost is the
    // request's host without its port, which passkeys are bound to. The access module
    // answers Passkeys.Off for start and register while Passkeys:Origins does
    // not name this host, so neither runs then. Register runs after step-up:
    // credentialEpoch is the acting token's, compared under the user-row
    // lock, and a first factor ends every other session and connected app
    // and returns the acting session's fresh pair.
    // List, rename and remove work while passkeys are off. Remove runs after
    // step-up, ends every other session and returns a fresh pair.
    Task<PasskeyCeremonyStart> StartPasskeyRegistrationAsync(
        Guid accountId, Guid userId, string requestHost, CancellationToken ct = default);

    Task<Result<PasskeyRegistration>> RegisterPasskeyAsync(
        Guid accountId, Guid userId, int credentialEpoch, Guid ceremony, string credentialJson, string name,
        string requestHost, CancellationToken ct = default);

    Task<IReadOnlyList<PasskeySummary>> ListPasskeysAsync(Guid accountId, Guid userId, CancellationToken ct = default);

    Task<Result> RenamePasskeyAsync(
        Guid accountId, Guid userId, byte[] credentialId, string name, CancellationToken ct = default);

    Task<Result<TokenPair>> RemovePasskeyAsync(
        Guid accountId, Guid userId, int credentialEpoch, byte[] credentialId, bool keepLastFactor, CancellationToken ct = default);
}
