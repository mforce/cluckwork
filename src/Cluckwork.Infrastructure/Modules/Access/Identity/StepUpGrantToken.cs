using System.Globalization;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Cluckwork.Application.Modules.Access.Contracts;
using Microsoft.Extensions.Options;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

// #308 — the step-up grant's JWT: signing a grant and reading one back. The
// threat model and every rule a grant is checked against are on
// StepUpGrantService, which issues and validates grants through this.
internal sealed class StepUpGrantToken(IOptions<JwtOptions> jwtOptions, TimeProvider timeProvider)
{
    // Never sourced from config — see the threat-model note on StepUpGrantService.
    internal const string Audience = "cluckwork-step-up";

    // The user's step-up logout epoch at the instant this grant was issued
    // (invariant decimal int). Logout revocation compares this against the user's
    // CURRENT epoch — an equality check on an integer, never a wall clock, so it
    // is immune to cross-replica clock skew (#338 review). Inside the signed
    // payload, so it is integrity-protected like every other claim.
    internal const string LogoutEpochClaim = "stepup_logout_epoch";

    // #309-style defensive cap ahead of parsing: a real grant is a compact JWT
    // a few hundred bytes long: 2048-bit RSA signature + a handful of short
    // claims comfortably fits; 4096 rejects a pathological header before it
    // reaches the JWT handler.
    private const int MaxTokenLength = 4096;

    internal StepUpGrant Mint(Guid accountId, ApplicationUser user)
    {
        var now = timeProvider.GetUtcNow();
        var expires = now.AddMinutes(Math.Max(1, jwtOptions.Value.StepUpGrantMinutes));
        var jti = Guid.NewGuid();


        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new(JwtRegisteredClaimNames.Jti, jti.ToString()),
            new("account_id", accountId.ToString()),
            // Embeds the CURRENT stamp so any later rotation (password
            // change/reset) invalidates this grant — see StepUpGrantService.
            new("security_stamp", user.SecurityStamp ?? string.Empty),
            // The user's step-up logout epoch NOW; logout advances it and this
            // grant is refused once it no longer matches. Read from the row this
            // method already validated. If a logout increments it between here and
            // first use, the grant is refused on use — the fail-safe direction.
            new(LogoutEpochClaim, user.StepUpLogoutEpoch.ToString(CultureInfo.InvariantCulture)),
        };

        var raw = InternalJwt.Sign(jwtOptions.Value, Audience, claims, now, expires);

        return new StepUpGrant(raw, expires);
    }

    // The grant's claims when it is well-formed, signed by this server, unexpired
    // and names (accountId, userId); null for every other token, so each failure
    // is the same denial. CheckedAt is the instant the expiry was checked against.
    internal GrantClaims? Read(Guid accountId, Guid userId, string? stepUpToken)
    {
        if (string.IsNullOrEmpty(stepUpToken) || stepUpToken.Length > MaxTokenLength)
            return null;

        var jwt = InternalJwt.Verify(jwtOptions.Value, Audience, stepUpToken);
        if (jwt is null) return null;

        var now = timeProvider.GetUtcNow();
        var expiresAt = new DateTimeOffset(jwt.ValidTo, TimeSpan.Zero);
        if (expiresAt <= now)
            return null; // expired

        var sub = jwt.Claims.FirstOrDefault(c => c.Type == JwtRegisteredClaimNames.Sub)?.Value;
        var acct = jwt.Claims.FirstOrDefault(c => c.Type == "account_id")?.Value;
        var jtiClaim = jwt.Claims.FirstOrDefault(c => c.Type == JwtRegisteredClaimNames.Jti)?.Value;
        var stamp = jwt.Claims.FirstOrDefault(c => c.Type == "security_stamp")?.Value;
        var epochClaim = jwt.Claims.FirstOrDefault(c => c.Type == LogoutEpochClaim)?.Value;
        // NumberStyles.None: digits only — no sign, whitespace or separators. A
        // missing or non-numeric epoch collapses into the same malformed-claims
        // denial rather than being guessed.
        if (sub != userId.ToString() || acct != accountId.ToString()
            || !Guid.TryParse(jtiClaim, out var jti) || stamp is null
            || !int.TryParse(epochClaim, NumberStyles.None, CultureInfo.InvariantCulture, out var grantEpoch))
            return null; // wrong-account / wrong-user / malformed claims

        return new GrantClaims(jti, stamp, grantEpoch, expiresAt, now);
    }
}

internal readonly record struct GrantClaims(
    Guid Jti, string SecurityStamp, int LogoutEpoch, DateTimeOffset ExpiresAt, DateTimeOffset CheckedAt)
{
    public override string ToString() => "[redacted]";
}
