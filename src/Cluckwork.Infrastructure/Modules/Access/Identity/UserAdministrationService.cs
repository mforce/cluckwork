using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Access.Users;
using Cluckwork.Domain.Common;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

public sealed class UserAdministrationService : IUserAdministrationService
{
    private readonly AccountUserEditor accountUserEditor;
    private readonly OwnerRoleChange ownerRoleChange;
    private readonly OwnerEmailChange ownerEmailChange;
    private readonly AccountUserActivation accountUserActivation;
    private readonly AdminPasswordReset adminPasswordReset;

    internal UserAdministrationService(
        AccountUserEditor accountUserEditor,
        OwnerRoleChange ownerRoleChange,
        OwnerEmailChange ownerEmailChange,
        AccountUserActivation accountUserActivation,
        AdminPasswordReset adminPasswordReset)
    {
        this.accountUserEditor = accountUserEditor;
        this.ownerRoleChange = ownerRoleChange;
        this.ownerEmailChange = ownerEmailChange;
        this.accountUserActivation = accountUserActivation;
        this.adminPasswordReset = adminPasswordReset;
    }

    public Task<Result<Guid>> CreateUserAsync(
        Guid accountId, string email, string password, string? role,
        string? name = null, bool mustChangePassword = false, CancellationToken ct = default) =>
        accountUserEditor.CreateUserAsync(accountId, email, password, role, name, mustChangePassword, ct);

    public Task<Result> UpdateUserAsync(
        Guid accountId, Guid userId, string? name, CancellationToken ct = default) =>
        accountUserEditor.UpdateUserAsync(accountId, userId, name, ct);

    public Task<Result> SetUserPasswordAsync(
        Guid accountId, Guid userId, string newPassword, CancellationToken ct = default) =>
        adminPasswordReset.SetUserPasswordAsync(accountId, userId, newPassword, ct);

    public Task<Result> ChangeUserRoleAsync(
        Guid accountId, Guid userId, string? role, Guid actingUserId, CancellationToken ct = default) =>
        ownerRoleChange.ChangeUserRoleAsync(accountId, userId, role, actingUserId, ct);

    public Task<Result> ChangeUserEmailAsync(
        Guid accountId, Guid userId, string email, Guid actingUserId, CancellationToken ct = default) =>
        ownerEmailChange.ChangeUserEmailAsync(accountId, userId, email, actingUserId, ct);

    public Task<Result> DisableUserAsync(
        Guid accountId, Guid userId, Guid actingUserId, string? reason,
        CancellationToken ct = default) =>
        accountUserActivation.DisableUserAsync(accountId, userId, actingUserId, reason, ct);

    public Task<Result> EnableUserAsync(
        Guid accountId, Guid userId, Guid actingUserId, CancellationToken ct = default) =>
        accountUserActivation.EnableUserAsync(accountId, userId, actingUserId, ct);

    public Task<Result> BreakGlassResetAsync(
        Guid accountId, Guid userId, string newPassword, string? reason,
        bool twoFactorCleared, int passkeysRemoved, bool mustChangePassword, CancellationToken ct = default) =>
        adminPasswordReset.BreakGlassResetAsync(accountId, userId, newPassword, reason, twoFactorCleared, passkeysRemoved, mustChangePassword, ct);

    public Task<Result> ResetUserTwoFactorAsync(
        Guid accountId, Guid userId, Guid actingUserId, CancellationToken ct = default) =>
        adminPasswordReset.ResetUserTwoFactorAsync(accountId, userId, actingUserId, ct);

    public Task<IReadOnlyList<UserSummary>> ListUsersAsync(Guid accountId, CancellationToken ct = default) =>
        accountUserEditor.ListUsersAsync(accountId, ct);
}
