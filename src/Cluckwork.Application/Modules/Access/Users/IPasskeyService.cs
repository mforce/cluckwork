using Cluckwork.Application.Modules.Access.Contracts;

namespace Cluckwork.Application.Modules.Access.Users;

// #1284 (record 1282): passkey management. The passkey sign-in steps stay on
// ISessionAuthenticationService with login.
public interface IPasskeyService
{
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

    // An Owner removes every passkey of another user of the farm (foreign id ->
    // NotFound), with the actor re-checked inside the account lock. A target
    // who had any loses every session and connected app.
    Task<Result> RemoveUserPasskeysAsync(
        Guid accountId, Guid userId, Guid actingUserId, CancellationToken ct = default);

    // #1284 — the clear-passkeys verb's work for one farm, under that farm's
    // tenant and the (clear-passkeys) system actor, which this resolves.
    Task<int> ClearPasskeysAsync(Guid accountId, string? reason, CancellationToken ct = default);
}
