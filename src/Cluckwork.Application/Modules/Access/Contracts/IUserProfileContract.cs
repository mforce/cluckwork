namespace Cluckwork.Application.Modules.Access.Contracts;

public interface IUserProfileContract
{
    Task<UserProfile?> GetUserAsync(Guid accountId, Guid userId, CancellationToken ct);

    Task<Result> SetLanguageAsync(
        SetLanguageCommand command, Guid accountId, Guid userId, CancellationToken ct);

    Task<Result> SetStepperUnitAsync(
        SetStepperUnitCommand command, Guid accountId, Guid userId, CancellationToken ct);

    // The account is the endpoint's tenant.
    Task<Result<TokenPair>> ChangeOwnPasswordAsync(
        ChangeOwnPasswordCommand command, Guid accountId, Guid userId, CancellationToken ct);
}
