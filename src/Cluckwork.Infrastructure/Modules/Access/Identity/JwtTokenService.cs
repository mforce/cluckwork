using Cluckwork.Application.Modules.Access.Contracts;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

public interface IJwtTokenService
{
    TokenPair CreateTokenPair(ApplicationUser user, IReadOnlyCollection<string> roles, string refreshToken);
}

public sealed class JwtTokenService(IOptions<JwtOptions> options, TimeProvider timeProvider) : IJwtTokenService
{
    public TokenPair CreateTokenPair(ApplicationUser user, IReadOnlyCollection<string> roles, string refreshToken)
    {
        var jwtOptions = options.Value;
        using var rsa = RSA.Create();
        rsa.ImportFromPem(PemKey.Normalize(jwtOptions.PrivateKeyPem));

        var now = timeProvider.GetUtcNow();
        var expires = now.AddMinutes(jwtOptions.AccessTokenMinutes);
        var credentials = new SigningCredentials(new RsaSecurityKey(rsa), SecurityAlgorithms.RsaSha256)
        {
            CryptoProviderFactory = new CryptoProviderFactory { CacheSignatureProviders = false }
        };

        // "role" is the short claim name the API validates against
        // (TokenValidationParameters.RoleClaimType) and the SPA decodes.
        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new(JwtRegisteredClaimNames.Email, user.Email ?? string.Empty),
            new("account_id", user.AccountId.ToString()),
            new("credential_epoch", user.CredentialEpoch.ToString(System.Globalization.CultureInfo.InvariantCulture))
        };
        claims.AddRange(roles.Select(r => new Claim("role", r)));
        // #283 — carried only when true (mirrors the role claims' omit-if-absent
        // shape). MustChangePasswordMiddleware reads this to block every
        // endpoint but auth/change-password + auth/logout until the first-run
        // admin (or anyone else whose password was force-reset) sets their own
        // password; claims.ts decodes the same claim to show the SPA's
        // first-login screen instead of the normal app shell. Since #364, the
        // password change that clears this flag also bumps CredentialEpoch, so
        // a token minted BEFORE it — carrying this claim or not — is rejected
        // by CredentialEpochMiddleware on its very next request; the ~15-min
        // access-token lifetime is now only a defense-in-depth ceiling, not
        // what actually bounds the old token's window.
        if (user.MustChangePassword)
            claims.Add(new Claim("must_change_password", "true"));
        // #1274: carried only for an enrolled user, minted from the row like the
        // flag above. The SPA shows step-up's code field from it.
        if (user.TwoFactorEnabled)
            claims.Add(new Claim("two_factor", "true"));
        // #1443 (record 1282 decision 17): carried only when the user has a passkey,
        // minted from the row like two_factor. The SPA offers passkey step-up from it.
        if (user.PasskeyCount > 0)
            claims.Add(new Claim("passkey", "true"));

        var token = new JwtSecurityToken(
            jwtOptions.Issuer,
            jwtOptions.Audience,
            claims,
            now.UtcDateTime,
            expires.UtcDateTime,
            credentials);

        return new TokenPair(
            new JwtSecurityTokenHandler().WriteToken(token), refreshToken, expires, user.AccountId);
    }
}
