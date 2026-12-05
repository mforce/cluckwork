using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Access.Users;
using Cluckwork.Application.Modules.Access.Users.SetStepperUnit;
using Cluckwork.Domain.Common;
using Microsoft.Extensions.Options;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

public sealed class UserProfileContract(
    SetStepperUnitHandler setStepperUnit,
    IUserProfileService profile,
    IOptions<PasskeyOptions> passkeyOrigins) : IUserProfileContract
{
    public Task<UserProfile?> GetUserAsync(Guid accountId, Guid userId, CancellationToken ct) =>
        profile.GetUserAsync(accountId, userId, ct);

    public Task<Result> SetLanguageAsync(
        SetLanguageCommand command, Guid accountId, Guid userId, CancellationToken ct) =>
        profile.SetLanguageAsync(accountId, userId, command.Language, ct);

    public Task<Result> SetStepperUnitAsync(
        SetStepperUnitCommand command, Guid accountId, Guid userId, CancellationToken ct) =>
        setStepperUnit.HandleAsync(command, accountId, userId, ct);

    public Task<Result<TokenPair>> ChangeOwnPasswordAsync(
        ChangeOwnPasswordCommand command, Guid accountId, Guid userId, CancellationToken ct)
    {
        Task<Result<TokenPair>> ChangePassword() => profile.ChangeOwnPasswordAsync(
            accountId, userId, command.CurrentPassword, command.NewPassword, command.Code, command.Passkey, ct);

        return command.Passkey is { } passkey ? passkeyOrigins.Value.WhenPasskeysOnAsync(passkey.RequestHost, ChangePassword) : ChangePassword();
    }
}
