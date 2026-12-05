using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Domain.Modules.Commerce.Contracts;

namespace Cluckwork.Application.Modules.Access.Users;

public interface IUserProfileService
{
    // #45 — one user's profile, account-scoped so a foreign id resolves to null,
    // never a cross-tenant read. Role is highest-wins (matches ListUsersAsync).
    Task<UserProfile?> GetUserAsync(Guid accountId, Guid userId, CancellationToken ct = default);

    // #45 — set/clear the user's language, account-scoped (foreign id -> NotFound).
    Task<Result> SetLanguageAsync(
        Guid accountId, Guid userId, string? language, CancellationToken ct = default);

    // #444 — set/clear the user's Daily Entry stepper pack-unit override,
    // account-scoped (foreign id -> NotFound). The caller (SetStepperUnitHandler)
    // has already confirmed a non-null unit is still an active EggUnitConversion —
    // this is a plain write, same shape as SetLanguageAsync.
    Task<Result> SetStepperUnitAsync(
        Guid accountId, Guid userId, EggUnit? unit, CancellationToken ct = default);

    // #165 — self-service change, proving the current password. Revokes every
    // refresh token for the user and returns a FRESH pair, so other devices are
    // signed out while the caller stays signed in on this one. A user with the
    // app or a passkey also proves code or passkey (#1274 decision 11, #1443).
    Task<Result<TokenPair>> ChangeOwnPasswordAsync(
        Guid accountId, Guid userId, string currentPassword, string newPassword, string? code,
        SecondFactorInput.Passkey? passkey, CancellationToken ct = default);
}
