using Cluckwork.Application.Modules.Access.Contracts;

namespace Cluckwork.Application.Modules.Access.Users;

// #165, #1274 decision 11, #1443: self-service password change, beside
// IIdentityProvider (#849 amendment).
public interface IPasswordChangeService
{
    // #165 — self-service change, proving the current password. Revokes every
    // refresh token for the user and returns a FRESH pair, so other devices are
    // signed out while the caller stays signed in on this one. A user with the
    // app or a passkey also proves code or passkey (#1274 decision 11, #1443).
    Task<Result<TokenPair>> ChangeOwnPasswordAsync(
        Guid accountId, Guid userId, string currentPassword, string newPassword, string? code,
        SecondFactorInput.Passkey? passkey, CancellationToken ct = default);
}
