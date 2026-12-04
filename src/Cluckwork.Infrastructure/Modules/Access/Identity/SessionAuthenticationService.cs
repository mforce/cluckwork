using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Access.Users;
using Cluckwork.Domain.Common;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

public sealed class SessionAuthenticationService : ISessionAuthenticationService
{
    private readonly FarmSignInLookup farms;
    private readonly PasswordSignIn passwordSignIn;
    private readonly FactorSignIn factorSignIn;
    private readonly RefreshTokenRotation refreshTokenRotation;
    private readonly SessionLogout sessionLogout;

    internal SessionAuthenticationService(
        FarmSignInLookup farms,
        PasswordSignIn passwordSignIn,
        FactorSignIn factorSignIn,
        RefreshTokenRotation refreshTokenRotation,
        SessionLogout sessionLogout)
    {
        this.farms = farms;
        this.passwordSignIn = passwordSignIn;
        this.factorSignIn = factorSignIn;
        this.refreshTokenRotation = refreshTokenRotation;
        this.sessionLogout = sessionLogout;
    }

    public Task<FarmSignIn?> ResolveFarmCodeAsync(string farmCode, CancellationToken ct = default) =>
        farms.ResolveFarmCodeAsync(farmCode, ct);

    public Task<Result<LoginStep>> LoginAsync(
        Guid accountId, string email, string password, CancellationToken ct = default) =>
        passwordSignIn.LoginAsync(accountId, email, password, ct);

    public Task<Result<TokenPair>> CompleteSecondFactorLoginAsync(
        string challenge, SecondFactorInput input, CancellationToken ct = default) =>
        factorSignIn.CompleteSecondFactorLoginAsync(challenge, input, ct);

    public Task<Result<PasskeyCeremonyStart>> StartSecondFactorPasskeyAsync(
        string? challenge, string requestHost, CancellationToken ct = default) =>
        factorSignIn.StartSecondFactorPasskeyAsync(challenge, requestHost, ct);

    public Task<PasskeyCeremonyStart> StartPasskeySignInAsync(string requestHost, CancellationToken ct = default) =>
        factorSignIn.StartPasskeySignInAsync(requestHost, ct);

    public Task<Result<PasskeySignIn>> PasskeyLoginAsync(
        Guid ceremony, string credentialJson, string? farmCode, string requestHost, CancellationToken ct = default) =>
        factorSignIn.PasskeyLoginAsync(ceremony, credentialJson, farmCode, requestHost, ct);

    public Task<RefreshOutcome> RefreshAsync(
        string refreshToken, CancellationToken ct = default, Guid? expectedAccountId = null) =>
        refreshTokenRotation.RefreshAsync(refreshToken, ct, expectedAccountId);

    public Task<RefreshTokenRevocationOutcome> RevokeRefreshTokenAsync(
        string refreshToken, CancellationToken ct = default, Guid? expectedAccountId = null) =>
        sessionLogout.RevokeRefreshTokenAsync(refreshToken, ct, expectedAccountId);

    public Task RecordLogoutAsync(Guid userId, CancellationToken ct = default) =>
        sessionLogout.RecordLogoutAsync(userId, ct);
}
