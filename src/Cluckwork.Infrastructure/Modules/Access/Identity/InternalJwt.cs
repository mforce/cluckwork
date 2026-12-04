using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using Microsoft.IdentityModel.Tokens;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

internal static class InternalJwt
{
    internal static string Sign(JwtOptions options, string audience, IEnumerable<Claim> claims,
        DateTimeOffset now, DateTimeOffset expires)
    {
        using var rsa = RSA.Create();
        rsa.ImportFromPem(PemKey.Normalize(options.PrivateKeyPem));
        var credentials = new SigningCredentials(Key(rsa), SecurityAlgorithms.RsaSha256);
        var token = new JwtSecurityToken(options.Issuer, audience, claims, now.UtcDateTime, expires.UtcDateTime, credentials);
        return new JwtSecurityTokenHandler().WriteToken(token);
    }

    internal static JwtSecurityToken? Verify(JwtOptions options, string audience, string token)
    {
        using var rsa = RSA.Create();
        rsa.ImportFromPem(PemKey.Normalize(options.PublicKeyPem));
        var parameters = new TokenValidationParameters
        {
            ValidAlgorithms = [SecurityAlgorithms.RsaSha256],
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidIssuer = options.Issuer,
            ValidAudience = audience,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = Key(rsa),
            ValidateLifetime = false, // Callers check expiry against their TimeProvider.
        };
        try
        {
            new JwtSecurityTokenHandler().ValidateToken(token, parameters, out var validated);
            return (JwtSecurityToken)validated;
        }
        catch (Exception ex) when (ex is SecurityTokenException or ArgumentException)
        {
            return null;
        }
    }

    // A cached signature provider would outlive the RSA instance it holds.
    private static RsaSecurityKey Key(RSA rsa) => new(rsa)
    {
        CryptoProviderFactory = new CryptoProviderFactory { CacheSignatureProviders = false },
    };
}
