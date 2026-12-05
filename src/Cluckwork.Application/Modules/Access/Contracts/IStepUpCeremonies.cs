namespace Cluckwork.Application.Modules.Access.Contracts;

// #1443 (record 1282 decision 9): passkey ceremony for step-up and
// change-password. Separate contract beside IStepUpGrantContract (#849 amendment).
public interface IStepUpCeremonies
{
    // Issues a StepUp ceremony bound to the caller, or Passkeys.Off while
    // Passkeys:Origins does not name requestHost.
    Task<Result<PasskeyCeremonyStart>> StartStepUpPasskeyAsync(
        Guid accountId, Guid userId, string requestHost, CancellationToken ct);
}
