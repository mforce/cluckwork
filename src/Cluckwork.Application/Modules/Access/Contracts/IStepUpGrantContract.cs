namespace Cluckwork.Application.Modules.Access.Contracts;

public interface IStepUpGrantContract
{
    // A passkey alone, or the password (and a code for an enrolled user).
    // Answers Passkeys.Off while Passkeys:Origins does not name passkey.RequestHost.
    Task<Result<StepUpGrant>> IssueStepUpGrantAsync(
        Guid accountId, Guid userId, string? currentPassword, string? code,
        SecondFactorInput.Passkey? passkey, CancellationToken ct);

    // #798 — spends a step-up grant on a decision outside user administration: approving
    // a connected app. Validates and consumes it exactly as the gated user operations do.
    Task<Result> ConsumeStepUpGrantAsync(
        Guid accountId, Guid userId, string? stepUpToken, CancellationToken ct);
}
