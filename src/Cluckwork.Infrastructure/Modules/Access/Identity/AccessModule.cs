using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Access.Users;
using Cluckwork.Application.Modules.Access.Users.AssignFlock;
using Cluckwork.Application.Modules.Access.Users.ChangeOwnPassword;
using Cluckwork.Application.Modules.Access.Users.ChangeUserEmail;
using Cluckwork.Application.Modules.Access.Users.ChangeUserRole;
using Cluckwork.Application.Modules.Access.Users.CreateUser;
using Cluckwork.Application.Modules.Access.Users.DisableUser;
using Cluckwork.Application.Modules.Access.Users.EnableUser;
using Cluckwork.Application.Modules.Access.Users.RemoveUserPasskeys;
using Cluckwork.Application.Modules.Access.Users.ResetUserTwoFactor;
using Cluckwork.Application.Modules.Access.Users.SetLanguage;
using Cluckwork.Application.Modules.Access.Users.SetStepperUnit;
using Cluckwork.Application.Modules.Access.Users.SetUserPassword;
using Cluckwork.Application.Modules.Access.Users.UpdateUser;
using Cluckwork.Application.Modules.FlockManagement.Contracts;
using Cluckwork.Domain.Common;
using Cluckwork.Infrastructure.Modules.Access.OAuth;
using Microsoft.Extensions.Options;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

// #857 — lives in Infrastructure because the session members read Identity
// configuration and services. It takes IIdentityProvider from DI, never
// the concrete provider, so a registered decorator stays in the path.
public sealed class AccessModule(
    CreateUserHandler createUser,
    UpdateUserHandler updateUser,
    SetUserPasswordHandler setUserPassword,
    ChangeUserRoleHandler changeUserRole,
    ChangeUserEmailHandler changeUserEmail,
    DisableUserHandler disableUser,
    EnableUserHandler enableUser,
    ResetUserTwoFactorHandler resetUserTwoFactor,
    RemoveUserPasskeysHandler removeUserPasskeys,
    AssignFlockHandler assignFlock,
    UnassignFlockHandler unassignFlock,
    SetLanguageHandler setLanguage,
    SetStepperUnitHandler setStepperUnit,
    ChangeOwnPasswordHandler changeOwnPassword,
    IIdentityProvider identity,
    IPasskeyService passkeys,
    IStepUpGrantService stepUp,
    IOptions<PasskeyOptions> passkeyOrigins,
    FirstRunStatusService firstRun,
    AuthSecurityEventLogger securityEvents,
    IOptions<JwtOptions> jwt,
    IUserRoleAssignmentRepository assignments,
    IFlockLookup flocks,
    ConnectedApps connectedApps) : IAccessModule
{
    public Task<Result<Guid>> CreateUserAsync(
        CreateUserCommand command, Guid accountId, Guid actingUserId, CancellationToken ct) =>
        createUser.HandleAsync(command, accountId, actingUserId, ct);

    public Task<IReadOnlyList<UserSummary>> ListUsersAsync(Guid accountId, CancellationToken ct) =>
        identity.ListUsersAsync(accountId, ct);

    public Task<Result> UpdateUserAsync(UpdateUserCommand command, Guid accountId, CancellationToken ct) =>
        updateUser.HandleAsync(command, accountId, ct);

    public Task<Result> SetUserPasswordAsync(
        SetUserPasswordCommand command, Guid accountId, Guid actingUserId, CancellationToken ct) =>
        setUserPassword.HandleAsync(command, accountId, actingUserId, ct);

    public Task<Result> ChangeUserRoleAsync(
        ChangeUserRoleCommand command, Guid accountId, Guid actingUserId, CancellationToken ct) =>
        changeUserRole.HandleAsync(command, accountId, actingUserId, ct);

    public Task<Result> ChangeUserEmailAsync(
        ChangeUserEmailCommand command, Guid accountId, Guid actingUserId, CancellationToken ct) =>
        changeUserEmail.HandleAsync(command, accountId, actingUserId, ct);

    public Task<Result> DisableUserAsync(
        DisableUserCommand command, Guid accountId, Guid actingUserId, CancellationToken ct) =>
        disableUser.HandleAsync(command, accountId, actingUserId, ct);

    public Task<Result> EnableUserAsync(
        EnableUserCommand command, Guid accountId, Guid actingUserId, CancellationToken ct) =>
        enableUser.HandleAsync(command, accountId, actingUserId, ct);

    public Task<Result> ResetUserTwoFactorAsync(
        ResetUserTwoFactorCommand command, Guid accountId, Guid actingUserId, CancellationToken ct) =>
        resetUserTwoFactor.HandleAsync(command, accountId, actingUserId, ct);

    public Task<Result> RemoveUserPasskeysAsync(
        RemoveUserPasskeysCommand command, Guid accountId, Guid actingUserId, CancellationToken ct) =>
        removeUserPasskeys.HandleAsync(command, accountId, actingUserId, ct);

    // #859 — names come from Flock Management's lookup, whose filtered read
    // decides which flocks this caller may see (#613): one bounded read for the
    // whole list, after the assignment read.
    public async Task<IReadOnlyList<UserFlockAssignment>> ListFlockAssignmentsAsync(Guid userId, CancellationToken ct)
    {
        var rows = await assignments.ListByUserAsync(userId, ct);
        var names = await flocks.GetDisplayNamesAsync(rows.Select(a => a.FlockId).OfType<Guid>().ToList(), ct);
        return rows.Select(a => new UserFlockAssignment(a.Id, a.FlockId,
            a.FlockId is { } id && names.TryGetValue(id, out var flock) ? flock.Name : null)).ToList();
    }

    public Task<Result<Guid>> AssignFlockAsync(
        AssignFlockCommand command, Guid accountId, Guid actingUserId, CancellationToken ct) =>
        assignFlock.HandleAsync(command, accountId, actingUserId, ct);

    public Task<Result> UnassignFlockAsync(
        UnassignFlockCommand command, Guid accountId, Guid actingUserId, CancellationToken ct) =>
        unassignFlock.HandleAsync(command, accountId, actingUserId, ct);

    public Task<UserProfile?> GetUserAsync(Guid accountId, Guid userId, CancellationToken ct) =>
        identity.GetUserAsync(accountId, userId, ct);

    public Task<Result> SetLanguageAsync(
        SetLanguageCommand command, Guid accountId, Guid userId, CancellationToken ct) =>
        setLanguage.HandleAsync(command, accountId, userId, ct);

    public Task<Result> SetStepperUnitAsync(
        SetStepperUnitCommand command, Guid accountId, Guid userId, CancellationToken ct) =>
        setStepperUnit.HandleAsync(command, accountId, userId, ct);

    public Task<FarmSignIn?> ResolveFarmCodeAsync(string farmCode, CancellationToken ct) =>
        identity.ResolveFarmCodeAsync(farmCode, ct);

    public Task<Result<LoginStep>> LoginAsync(Guid accountId, string email, string password, CancellationToken ct) =>
        identity.LoginAsync(accountId, email, password, ct);

    // A passkey answer runs a ceremony, so it is Passkeys.Off at a host no
    // origin names; a code is not.
    public Task<Result<TokenPair>> CompleteSecondFactorLoginAsync(string challenge, SecondFactorInput input, CancellationToken ct) =>
        input is SecondFactorInput.Passkey passkey
            ? WhenPasskeysOnAsync(passkey.RequestHost, () => identity.CompleteSecondFactorLoginAsync(challenge, input, ct))
            : identity.CompleteSecondFactorLoginAsync(challenge, input, ct);

    public Task<Result<PasskeyCeremonyStart>> StartSecondFactorPasskeyAsync(string? challenge, string requestHost, CancellationToken ct) =>
        WhenPasskeysOnAsync(requestHost, () => identity.StartSecondFactorPasskeyAsync(challenge, requestHost, ct));

    public Task<Result<PasskeyCeremonyStart>> StartPasskeySignInAsync(string requestHost, CancellationToken ct) =>
        WhenPasskeysOnAsync(requestHost, async () => Result.Success(await identity.StartPasskeySignInAsync(requestHost, ct)));

    public Task<Result<PasskeySignIn>> PasskeyLoginAsync(
        Guid ceremony, string credentialJson, string? farmCode, string requestHost, CancellationToken ct) =>
        WhenPasskeysOnAsync(requestHost, () => identity.PasskeyLoginAsync(ceremony, credentialJson, farmCode, requestHost, ct));

    public Task<bool> IsFirstRunProvisionedAsync(CancellationToken ct) => firstRun.IsProvisionedAsync(ct);

    public void RecordLoginFailure() => securityEvents.LoginFailed();

    public Task<Result<TokenPair>> RefreshAsync(string refreshToken, Guid? expectedAccountId, CancellationToken ct) =>
        identity.RefreshAsync(refreshToken, ct, expectedAccountId);

    public Task<RefreshTokenRevocationOutcome> RevokeRefreshTokenAsync(
        string refreshToken, Guid? expectedAccountId, CancellationToken ct) =>
        identity.RevokeRefreshTokenAsync(refreshToken, ct, expectedAccountId);

    public Task RecordLogoutAsync(Guid userId, CancellationToken ct) => identity.RecordLogoutAsync(userId, ct);

    public Task<Result<TokenPair>> ChangeOwnPasswordAsync(
        ChangeOwnPasswordCommand command, Guid accountId, Guid userId, CancellationToken ct) =>
        command.Passkey is { } passkey
            ? WhenPasskeysOnAsync(passkey.RequestHost, () => changeOwnPassword.HandleAsync(command, accountId, userId, ct))
            : changeOwnPassword.HandleAsync(command, accountId, userId, ct);

    // #1274 decision 8, #1443: an Owner keeps at least one factor while
    // RequireForOwners is on. The untracked read refuses before the grant is
    // spent; IdentityProvider.TurnOffTwoFactorAsync and
    // PasskeyService.RemovePasskeyAsync re-check under the user-row lock.
    public Task<Result<TokenPair?>> TurnOffTwoFactorAsync(
        Guid accountId, Guid userId, int credentialEpoch, string? stepUpToken, bool keepLastFactor, CancellationToken ct) =>
        WithLastFactorGuardAsync(accountId, userId, stepUpToken, keepLastFactor: keepLastFactor,
            status => TwoFactorCredentials.TurnOffLeavesNoFactor(hasPasskey: status.Passkeys > 0),
            SecondFactorErrors.OwnerCannotTurnOff,
            () => identity.TurnOffTwoFactorAsync(accountId, userId, credentialEpoch, keepLastFactor: keepLastFactor, ct), ct);

    public Task<TwoFactorStatus> GetTwoFactorStatusAsync(Guid accountId, Guid userId, CancellationToken ct) =>
        identity.GetTwoFactorStatusAsync(accountId, userId, ct);

    public Task<Result<EnrolmentStart>> StartTwoFactorEnrolmentAsync(
        Guid accountId, Guid userId, int credentialEpoch, string? stepUpToken, CancellationToken ct) =>
        WithGrantAsync(accountId, userId, stepUpToken,
            () => identity.StartTwoFactorEnrolmentAsync(accountId, userId, credentialEpoch, ct), ct);

    public Task<Result<EnrolmentConfirmation>> ConfirmTwoFactorEnrolmentAsync(
        Guid accountId, Guid userId, string? code, CancellationToken ct) =>
        identity.ConfirmTwoFactorEnrolmentAsync(accountId, userId, code, ct);

    public Task<Result<IReadOnlyList<string>>> RegenerateRecoveryCodesAsync(
        Guid accountId, Guid userId, int credentialEpoch, string? stepUpToken, CancellationToken ct) =>
        WithGrantAsync(accountId, userId, stepUpToken,
            () => identity.RegenerateRecoveryCodesAsync(accountId, userId, credentialEpoch, ct), ct);

    public Task<Result<PasskeyCeremonyStart>> StartPasskeyRegistrationAsync(
        Guid accountId, Guid userId, string requestHost, CancellationToken ct) =>
        WhenPasskeysOnAsync(requestHost,
            async () => Result.Success(await passkeys.StartPasskeyRegistrationAsync(accountId, userId, requestHost, ct)));

    // Decision 15: the grant is spent at the finish, before the transaction.
    public Task<Result<PasskeyRegistration>> RegisterPasskeyAsync(
        Guid accountId, Guid userId, int credentialEpoch, string? stepUpToken,
        Guid ceremony, string credentialJson, string name, string requestHost, CancellationToken ct) =>
        WhenPasskeysOnAsync(requestHost, () => WithGrantAsync(accountId, userId, stepUpToken,
            () => passkeys.RegisterPasskeyAsync(accountId, userId, credentialEpoch, ceremony, credentialJson, name, requestHost, ct), ct));

    private Task<Result<T>> WhenPasskeysOnAsync<T>(string requestHost, Func<Task<Result<T>>> work) =>
        passkeyOrigins.Value.IsOnFor(requestHost) ? work() : Task.FromResult(Result.Failure<T>(SecondFactorErrors.PasskeysOff));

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

    // Reuses GetTwoFactorStatusAsync (which runs an extra recovery-code count
    // for an app user) because avoiding it would widen a frozen contract or
    // AccessModule's constructor.
    private async Task<Result<T>> WithLastFactorGuardAsync<T>(
        Guid accountId, Guid userId, string? stepUpToken, bool keepLastFactor,
        Func<TwoFactorStatus, bool> leavesNoFactor, Error refusal,
        Func<Task<Result<T>>> work, CancellationToken ct)
    {
        if (keepLastFactor && leavesNoFactor(await identity.GetTwoFactorStatusAsync(accountId, userId, ct)))
            return Result.Failure<T>(refusal);
        return await WithGrantAsync(accountId, userId, stepUpToken, work, ct);
    }

    // The caller's own two-factor routes check their step-up grant here, not
    // in a handler. The grant is spent before the work starts, so the work
    // itself must check that the session is still current.
    private async Task<Result<T>> WithGrantAsync<T>(
        Guid accountId, Guid userId, string? stepUpToken, Func<Task<Result<T>>> work, CancellationToken ct)
    {
        var proof = await stepUp.ValidateAsync(accountId, userId, stepUpToken, ct);
        return proof.IsSuccess ? await work() : Result.Failure<T>(proof.Error);
    }

    public Task<Result<StepUpGrant>> IssueStepUpGrantAsync(
        Guid accountId, Guid userId, string? currentPassword, string? code,
        SecondFactorInput.Passkey? passkey, CancellationToken ct) =>
        passkey is not null
            ? WhenPasskeysOnAsync(passkey.RequestHost, () => stepUp.IssueAsync(accountId, userId, currentPassword, code, passkey, ct))
            : stepUp.IssueAsync(accountId, userId, currentPassword, code, passkey: null, ct);

    public Task<Result> ConsumeStepUpGrantAsync(
        Guid accountId, Guid userId, string? stepUpToken, CancellationToken ct) =>
        stepUp.ValidateAsync(accountId, userId, stepUpToken, ct);

    public Task<IReadOnlyList<AppConnection>> ListConnectedAppsAsync(Guid userId, CancellationToken ct) =>
        connectedApps.ListAsync(userId, ct);

    public Task<IReadOnlyList<AppConnection>> ListFarmConnectedAppsAsync(Guid accountId, CancellationToken ct) =>
        connectedApps.ListFarmAsync(accountId, ct);

    public Task<Result> DisconnectAppAsync(Guid accountId, Guid userId, string clientId, CancellationToken ct) =>
        connectedApps.DisconnectAsync(accountId, userId, clientId, ct);

    public int RefreshTokenLifetimeDays => jwt.Value.RefreshTokenDays;
}
