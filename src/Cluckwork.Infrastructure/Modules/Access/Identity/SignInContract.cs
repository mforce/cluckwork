using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Access.Users;
using Cluckwork.Domain.Common;
using Microsoft.Extensions.Options;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

public sealed class SignInContract(
    ISessionAuthenticationService sessions,
    IOptions<PasskeyOptions> passkeyOrigins,
    FirstRunStatusService firstRun,
    AuthSecurityEventLogger securityEvents) : ISignInContract
{
    public Task<FarmSignIn?> ResolveFarmCodeAsync(string farmCode, CancellationToken ct) =>
        sessions.ResolveFarmCodeAsync(farmCode, ct);

    public Task<Result<LoginStep>> LoginAsync(Guid accountId, string email, string password, CancellationToken ct) =>
        sessions.LoginAsync(accountId, email, password, ct);

    // A passkey answer runs a ceremony, so it is Passkeys.Off at a host no
    // origin names; a code is not.
    public Task<Result<TokenPair>> CompleteSecondFactorLoginAsync(string challenge, SecondFactorInput input, CancellationToken ct) =>
        input is SecondFactorInput.Passkey passkey
            ? passkeyOrigins.Value.WhenPasskeysOnAsync(passkey.RequestHost, () => sessions.CompleteSecondFactorLoginAsync(challenge, input, ct))
            : sessions.CompleteSecondFactorLoginAsync(challenge, input, ct);

    public Task<Result<PasskeyCeremonyStart>> StartSecondFactorPasskeyAsync(string? challenge, string requestHost, CancellationToken ct) =>
        passkeyOrigins.Value.WhenPasskeysOnAsync(requestHost, () => sessions.StartSecondFactorPasskeyAsync(challenge, requestHost, ct));

    public Task<Result<PasskeyCeremonyStart>> StartPasskeySignInAsync(string requestHost, CancellationToken ct) =>
        passkeyOrigins.Value.WhenPasskeysOnAsync(requestHost, async () => Result.Success(await sessions.StartPasskeySignInAsync(requestHost, ct)));

    public Task<Result<PasskeySignIn>> PasskeyLoginAsync(
        Guid ceremony, string credentialJson, string? farmCode, string requestHost, CancellationToken ct) =>
        passkeyOrigins.Value.WhenPasskeysOnAsync(requestHost, () => sessions.PasskeyLoginAsync(ceremony, credentialJson, farmCode, requestHost, ct));

    public Task<bool> IsFirstRunProvisionedAsync(CancellationToken ct) => firstRun.IsProvisionedAsync(ct);

    public void RecordLoginFailure() => securityEvents.LoginFailed();
}
