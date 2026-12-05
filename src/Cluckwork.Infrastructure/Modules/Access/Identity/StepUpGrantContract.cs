using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Access.Users;
using Cluckwork.Domain.Common;
using Microsoft.Extensions.Options;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

public sealed class StepUpGrantContract(
    IStepUpGrantService stepUp,
    IOptions<PasskeyOptions> passkeyOrigins) : IStepUpGrantContract
{
    public Task<Result<StepUpGrant>> IssueStepUpGrantAsync(
        Guid accountId, Guid userId, string? currentPassword, string? code,
        SecondFactorInput.Passkey? passkey, CancellationToken ct) =>
        passkey is not null
            ? passkeyOrigins.Value.WhenPasskeysOnAsync(passkey.RequestHost, () => stepUp.IssueAsync(accountId, userId, currentPassword, code, passkey, ct))
            : stepUp.IssueAsync(accountId, userId, currentPassword, code, passkey: null, ct);

    public Task<Result> ConsumeStepUpGrantAsync(
        Guid accountId, Guid userId, string? stepUpToken, CancellationToken ct) =>
        stepUp.ValidateAsync(accountId, userId, stepUpToken, ct);
}
