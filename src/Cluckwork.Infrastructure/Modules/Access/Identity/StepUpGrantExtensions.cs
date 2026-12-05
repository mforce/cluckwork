using Cluckwork.Application.Modules.Access.Users;
using Cluckwork.Domain.Common;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

internal static class StepUpGrantExtensions
{
    // Spend the grant before any target lookup or mutation. Factor changes
    // recheck the acting session under the user-row lock.
    internal static async Task<Result<T>> WithGrantAsync<T>(
        this IStepUpGrantService stepUp, Guid accountId, Guid userId, string? stepUpToken, Func<Task<Result<T>>> work, CancellationToken ct)
    {
        var proof = await stepUp.ValidateAsync(accountId, userId, stepUpToken, ct);
        return proof.IsSuccess ? await work() : Result.Failure<T>(proof.Error);
    }

    internal static async Task<Result> WithGrantAsync(
        this IStepUpGrantService stepUp, Guid accountId, Guid userId, string? stepUpToken, Func<Task<Result>> work, CancellationToken ct)
    {
        var proof = await stepUp.ValidateAsync(accountId, userId, stepUpToken, ct);
        return proof.IsSuccess ? await work() : proof;
    }
}
