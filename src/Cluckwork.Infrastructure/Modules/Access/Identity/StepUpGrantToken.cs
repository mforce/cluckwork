using System.Globalization;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using Cluckwork.Application.Modules.Access.Contracts;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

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

        using var rsa = RSA.Create();
        rsa.ImportFromPem(PemKey.Normalize(jwtOptions.Value.PrivateKeyPem));
        var credentials = new SigningCredentials(new RsaSecurityKey(rsa), SecurityAlgorithms.RsaSha256)
        {
            CryptoProviderFactory = new CryptoProviderFactory { CacheSignatureProviders = false }
        };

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

        var token = new JwtSecurityToken(
            jwtOptions.Value.Issuer, Audience, claims, now.UtcDateTime, expires.UtcDateTime, credentials);
        var raw = new JwtSecurityTokenHandler().WriteToken(token);

        return new StepUpGrant(raw, expires);
    }

    // The grant's claims when it is well-formed, signed by this server, unexpired
    // and names (accountId, userId); null for every other token, so each failure
    // is the same denial. CheckedAt is the instant the expiry was checked against.
    internal GrantClaims? Read(Guid accountId, Guid userId, string? stepUpToken)
    {
        if (string.IsNullOrEmpty(stepUpToken) || stepUpToken.Length > MaxTokenLength)
            return null;

        using var rsa = RSA.Create();
        rsa.ImportFromPem(PemKey.Normalize(jwtOptions.Value.PublicKeyPem));

        var parameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = jwtOptions.Value.Issuer,
            ValidateAudience = true,
            ValidAudience = Audience,
            ValidateIssuerSigningKey = true,
            // CacheSignatureProviders = false, exactly as Mint does for
            // the signing side, and for the same reason — found while adding
            // the atomic-admission test in StepUpAuthTests, but a defect in its own right.
            // `rsa` is disposed when this method returns, while the DEFAULT
            // CryptoProviderFactory caches the verifying SignatureProvider
            // process-wide, keyed on the KEY MATERIAL. Two validations close
            // enough together therefore hand the second one a cached provider
            // still holding the FIRST call's now-disposed RSA, and the token
            // fails with SecurityTokenSignatureKeyNotFoundException — i.e. a
            // perfectly good grant is refused because an unrelated grant was
            // validated moments earlier. It fails CLOSED, so it was never a
            // security hole, but it is a real and timing-dependent denial of
            // a legitimate step-up; the key is loaded from config on every
            // call anyway, so there is nothing for the cache to save here.
            //
            // It also mattered for the single-use guarantee's test coverage:
            // a replay's SECOND validation is precisely a back-to-back pair,
            // so CreateOwner_ReplayedStepUp_SecondUseIs403 could be satisfied
            // by this spurious signature failure instead of by the registry
            // actually refusing the jti — green for the wrong reason.
            IssuerSigningKey = new RsaSecurityKey(rsa)
            {
                CryptoProviderFactory = new CryptoProviderFactory { CacheSignatureProviders = false }
            },
            // Expiry is enforced MANUALLY below against the injected
            // TimeProvider rather than the wall clock — the same convention
            // refresh tokens already use (IdentityProvider.RefreshAsync) — so
            // tests can move time deterministically instead of sleeping.
            ValidateLifetime = false,
        };

        JwtSecurityToken jwt;
        try
        {
            new JwtSecurityTokenHandler().ValidateToken(stepUpToken, parameters, out var validated);
            jwt = (JwtSecurityToken)validated;
        }
        catch (SecurityTokenException)
        {
            // Malformed, wrong audience/issuer, or a bad/foreign signature —
            // all collapse to the same non-enumerating denial.
            return null;
        }
        catch (ArgumentException)
        {
            // Not even parseable as a JWT.
            return null;
        }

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
