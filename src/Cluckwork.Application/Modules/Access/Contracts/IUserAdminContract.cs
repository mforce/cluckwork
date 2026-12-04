namespace Cluckwork.Application.Modules.Access.Contracts;

public interface IUserAdminContract
{
    Task<Result<Guid>> CreateUserAsync(
        CreateUserCommand command, Guid accountId, Guid actingUserId, CancellationToken ct);

    Task<IReadOnlyList<UserSummary>> ListUsersAsync(Guid accountId, CancellationToken ct);

    Task<Result> UpdateUserAsync(UpdateUserCommand command, Guid accountId, CancellationToken ct);

    Task<Result> SetUserPasswordAsync(
        SetUserPasswordCommand command, Guid accountId, Guid actingUserId, CancellationToken ct);

    Task<Result> ChangeUserRoleAsync(
        ChangeUserRoleCommand command, Guid accountId, Guid actingUserId, CancellationToken ct);

    Task<Result> ChangeUserEmailAsync(
        ChangeUserEmailCommand command, Guid accountId, Guid actingUserId, CancellationToken ct);

    Task<Result> DisableUserAsync(
        DisableUserCommand command, Guid accountId, Guid actingUserId, CancellationToken ct);

    Task<Result> EnableUserAsync(
        EnableUserCommand command, Guid accountId, Guid actingUserId, CancellationToken ct);

    Task<Result> ResetUserTwoFactorAsync(
        ResetUserTwoFactorCommand command, Guid accountId, Guid actingUserId, CancellationToken ct);

    Task<Result> RemoveUserPasskeysAsync(
        RemoveUserPasskeysCommand command, Guid accountId, Guid actingUserId, CancellationToken ct);
}
