using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Access.Users;
using Cluckwork.Application.Modules.Access.Users.CreateUser;
using Cluckwork.Domain.Common;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

public sealed class UserAdminContract(
    IUserAdministrationService admin,
    IUserProfileService profile,
    IPasskeyService passkeys,
    IStepUpGrantService stepUp) : IUserAdminContract
{
    public Task<Result<Guid>> CreateUserAsync(
        CreateUserCommand command, Guid accountId, Guid actingUserId, CancellationToken ct) =>
        stepUp.WithGrantAsync(accountId, actingUserId, command.StepUpToken,
            () => admin.CreateUserAsync(accountId, command.Email.Trim(), command.Password,
                command.Role == CreateUserValidator.WorkerRole ? null : command.Role, UserName.Normalize(command.Name), ct: ct), ct);

    public Task<IReadOnlyList<UserSummary>> ListUsersAsync(Guid accountId, CancellationToken ct) =>
        admin.ListUsersAsync(accountId, ct);

    public Task<Result> UpdateUserAsync(UpdateUserCommand command, Guid accountId, CancellationToken ct) =>
        admin.UpdateUserAsync(accountId, command.UserId, UserName.Normalize(command.Name), ct);

    public Task<Result> SetUserPasswordAsync(
        SetUserPasswordCommand command, Guid accountId, Guid actingUserId, CancellationToken ct) =>
        stepUp.WithGrantAsync(accountId, actingUserId, command.StepUpToken, async () =>
            await profile.GetUserAsync(accountId, command.UserId, ct) is null
                ? Result.Failure(Error.NotFound("Users", command.UserId))
                : await admin.SetUserPasswordAsync(accountId, command.UserId, command.NewPassword, ct), ct);

    public Task<Result> ChangeUserRoleAsync(
        ChangeUserRoleCommand command, Guid accountId, Guid actingUserId, CancellationToken ct) =>
        stepUp.WithGrantAsync(accountId, actingUserId, command.StepUpToken,
            () => admin.ChangeUserRoleAsync(accountId, command.UserId,
                command.Role == CreateUserValidator.WorkerRole ? null : command.Role, actingUserId, ct), ct);

    public Task<Result> ChangeUserEmailAsync(
        ChangeUserEmailCommand command, Guid accountId, Guid actingUserId, CancellationToken ct) =>
        stepUp.WithGrantAsync(accountId, actingUserId, command.StepUpToken,
            () => admin.ChangeUserEmailAsync(accountId, command.UserId, command.Email.Trim(), actingUserId, ct), ct);

    public Task<Result> DisableUserAsync(
        DisableUserCommand command, Guid accountId, Guid actingUserId, CancellationToken ct) =>
        stepUp.WithGrantAsync(accountId, actingUserId, command.StepUpToken,
            () => admin.DisableUserAsync(accountId, command.UserId, actingUserId,
                string.IsNullOrWhiteSpace(command.Reason) ? null : command.Reason.Trim(), ct), ct);

    public Task<Result> EnableUserAsync(
        EnableUserCommand command, Guid accountId, Guid actingUserId, CancellationToken ct) =>
        stepUp.WithGrantAsync(accountId, actingUserId, command.StepUpToken,
            () => admin.EnableUserAsync(accountId, command.UserId, actingUserId, ct), ct);

    public Task<Result> ResetUserTwoFactorAsync(
        ResetUserTwoFactorCommand command, Guid accountId, Guid actingUserId, CancellationToken ct) =>
        stepUp.WithGrantAsync(accountId, actingUserId, command.StepUpToken,
            () => admin.ResetUserTwoFactorAsync(accountId, command.UserId, actingUserId, ct), ct);

    public Task<Result> RemoveUserPasskeysAsync(
        RemoveUserPasskeysCommand command, Guid accountId, Guid actingUserId, CancellationToken ct) =>
        stepUp.WithGrantAsync(accountId, actingUserId, command.StepUpToken,
            () => passkeys.RemoveUserPasskeysAsync(accountId, command.UserId, actingUserId, ct), ct);
}
