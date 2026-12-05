using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Access.Users;
using Microsoft.Extensions.Options;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

public sealed class AuthSessionContract(
    ISessionAuthenticationService sessions,
    IOptions<JwtOptions> jwt) : IAuthSessionContract
{
    public Task<RefreshOutcome> RefreshAsync(string refreshToken, Guid? expectedAccountId, CancellationToken ct) =>
        sessions.RefreshAsync(refreshToken, ct, expectedAccountId);

    public Task<RefreshTokenRevocationOutcome> RevokeRefreshTokenAsync(
        string refreshToken, Guid? expectedAccountId, CancellationToken ct) =>
        sessions.RevokeRefreshTokenAsync(refreshToken, ct, expectedAccountId);

    public Task RecordLogoutAsync(Guid userId, CancellationToken ct) => sessions.RecordLogoutAsync(userId, ct);

    public int RefreshTokenLifetimeDays => jwt.Value.RefreshTokenDays;
}
