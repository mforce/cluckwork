namespace Cluckwork.Application.Modules.Access.Contracts;

public interface IAuthSessionContract
{
    Task<RefreshOutcome> RefreshAsync(string refreshToken, Guid? expectedAccountId, CancellationToken ct);

    Task<RefreshTokenRevocationOutcome> RevokeRefreshTokenAsync(
        string refreshToken, Guid? expectedAccountId, CancellationToken ct);

    Task RecordLogoutAsync(Guid userId, CancellationToken ct);

    // Jwt:RefreshTokenDays, the refresh cookie's lifetime. Only this value
    // leaves the JWT options; the signing keys stay in Identity.
    int RefreshTokenLifetimeDays { get; }
}
