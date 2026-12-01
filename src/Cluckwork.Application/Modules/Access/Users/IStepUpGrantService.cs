using Cluckwork.Application.Modules.Access.Contracts;

namespace Cluckwork.Application.Modules.Access.Users;

// #308/#360/#606 — recent-authentication proof required for every interactive
// user creation, administrative password reset, role change (#355),
// login-email change and disable/re-enable (#356), and flock assignment or
// unassignment (#606). A grant is minted by re-confirming the CALLER's
// current password
// (IssueAsync) and is a short-lived, single-use, audience-limited credential
// distinct from the normal access token. See the threat-model comment on
// Cluckwork.Infrastructure.Modules.Access.Identity.StepUpGrantService for the full design.
public interface IStepUpGrantService
{
    // Verifies currentPassword (and code when enrolled) or passkey for
    // (accountId, userId) and mints a grant bound to that account+user.
    // Exactly one of currentPassword and passkey is set (#1443). Fails
    // non-enumerating: the same error whether the user cannot be found,
    // belongs to a different account, or the password is wrong; a refused
    // passkey answers Auth.PasskeyRefused.
    Task<Result<StepUpGrant>> IssueAsync(
        Guid accountId, Guid userId, string? currentPassword, string? code,
        SecondFactorInput.Passkey? passkey, CancellationToken ct = default);

    // Verifies a grant presented for (accountId, userId): well-formed, signed,
    // unexpired, matching account+user, matching the user's CURRENT security
    // stamp (so a password change/reset revokes it), not replayed, and not
    // issued before the user's last logout. Every failure reason maps to the
    // SAME error (StepUpErrorCodes.Required) — the caller must not be able to
    // distinguish "expired" from "revoked" from "missing" (non-enumerating,
    // #308 acceptance criteria).
    Task<Result> ValidateAsync(
        Guid accountId, Guid userId, string? stepUpToken, CancellationToken ct = default);
}

