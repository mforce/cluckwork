using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Domain.Common;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

// Password login persists lockout charges outside IdempotentUnit so a refused request still counts.
internal sealed class PasswordSignIn(
    PasswordVerificationService passwordVerification,
    UserManager<ApplicationUser> userManager,
    AppDbContext db,
    IOptions<JwtOptions> jwtOptions,
    TimeProvider timeProvider,
    UserSessionControl sessions)
{
    private static readonly Error InvalidCredentials =
        Error.Validation("Identity.InvalidCredentials", "Invalid email or password.");

    public async Task<Result<LoginStep>> LoginAsync(
        Guid accountId, string email, string password, CancellationToken ct = default)
    {
        var (rawToken, tokenHash) = UserSessionControl.GenerateRefreshToken();
        LoginStep.SignedIn? delivered = null;
        try
        {
            return await passwordVerification.VerifyByEmailAsync(
                accountId,
                email,
                password,
                async (context, token) =>
                {
                    var user = context.User;

                    // #1274 decision 5: a correct password mints nothing for an
                    // enrolled user and does not reset AccessFailedCount; commit
                    // only when a weak password hash was upgraded.
                    var secondFactors = TwoFactorCredentials.SecondFactorsOf(user);
                    if (secondFactors.Count > 0)
                    {
                        await context.PersistRehashIfNeededAsync();
                        return Result.Success<LoginStep>(
                            SecondFactorChallenge.Issue(user, secondFactors, jwtOptions.Value, timeProvider.GetUtcNow()));
                    }

                    // Under UserRowLock, clearing accumulated failures (and any
                    // rehash) and inserting the refresh token commit atomically.
                    await context.PersistRehashOrResetFailedCountAsync();
                    db.RefreshTokens.Add(sessions.NewToken(user, tokenHash, signedInAt: timeProvider.GetUtcNow()));
                    await db.SaveChangesAsync(token);
                    var roles = await userManager.GetRolesAsync(user);
                    delivered = new LoginStep.SignedIn(sessions.CreateTokenPair(user, [.. roles], rawToken));
                    context.MarkDirty();
                    return Result.Success<LoginStep>(delivered);
                },
                () => Result.Failure<LoginStep>(InvalidCredentials),
                ct);
        }
        catch (Exception)
        {
            // #269 — ambiguous commit: if the refresh token minted by this
            // single attempt is durable, the whole unit committed; deliver it.
            // Otherwise the real error stands.
            if (delivered is null || !await sessions.MintedTokenIsDurableAsync(tokenHash)) throw;
            return Result.Success<LoginStep>(delivered);
        }
    }
}
