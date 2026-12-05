using System.Globalization;
using System.Security.Cryptography;
using Cluckwork.Api.Configuration;
using Cluckwork.Infrastructure.Modules.Access.Identity;

namespace Cluckwork.Api.Hosting;

internal static class IdentityBootGuards
{
    // #798 — a Production serving process always runs the authorization server, so it
    // needs its public https URL. Elsewhere a configured issuer turns the server on. The
    // issuer is never derived from the request's Host, because discovery would then vary
    // with it (#538).
    internal static Uri? OAuthIssuer(
        IConfiguration configuration, IHostEnvironment environment, ProcessRole role)
    {
        var issuer = configuration["OAuth:Issuer"];
        if (role is not ProcessRole.Serving) return null;
        if (environment.IsProduction()) return EnsureOAuthIssuer(issuer);
        if (string.IsNullOrWhiteSpace(issuer)) return null;

        return Uri.TryCreate(issuer, UriKind.Absolute, out var uri)
            ? uri
            : throw new InvalidOperationException(
                $"OAuth:Issuer must be an absolute URI, and '{issuer}' is not.");
    }

    internal static void CheckSessionOptions(IConfiguration configuration)
    {
        EnsureIntRange(configuration, $"{EnrolledSessionOptions.SectionName}:{nameof(EnrolledSessionOptions.EnrolledSessionMaxDays)}",
            EnrolledSessionOptions.MinDays, EnrolledSessionOptions.MaxDays);
        EnsureIntRange(configuration, $"{OwnerGraceOptions.SectionName}:{nameof(OwnerGraceOptions.OwnerGraceDays)}",
            OwnerGraceOptions.MinDays, OwnerGraceOptions.MaxDays);
        EnsureRequireForOwners(configuration);
    }

    private static void EnsureIntRange(IConfiguration configuration, string key, int min, int max)
    {
        if (configuration[key] is not { } value) return;
        if (!int.TryParse(value, NumberStyles.Integer, CultureInfo.InvariantCulture, out var days) || days < min || days > max)
            throw new InvalidOperationException($"{key} must be a whole number from {min} to {max}, and '{value}' is not.");
    }

    // #1281: WarnIfRelaxed's bind already kills a boot on a value that is not
    // true or false; this guard names the key in the message and gives the
    // serving-guard registries a row.
    private static void EnsureRequireForOwners(IConfiguration configuration)
    {
        const string key = $"{OwnerGraceOptions.SectionName}:{nameof(OwnerGraceOptions.RequireForOwners)}";
        if (configuration[key] is { } value && !bool.TryParse(value, out _))
            throw new InvalidOperationException($"{key} must be true or false, and '{value}' is not.");
    }

    private static Uri EnsureOAuthIssuer(string? issuer)
    {
        if (string.IsNullOrWhiteSpace(issuer))
            throw new InvalidOperationException(
                "OAuth:Issuer is not configured. Set it to this deployment's public https URL, "
                + "for example https://farm.example/.");

        // Discovery builds every endpoint URL under it, which a query or fragment would break.
        return Uri.TryCreate(issuer, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps
            && uri.Query.Length == 0 && uri.Fragment.Length == 0
            ? uri
            : throw new InvalidOperationException(
                $"OAuth:Issuer must be an absolute https URL, and '{issuer}' is not.");
    }

    // Serving-only (#347). A one-shot verb neither issues nor validates a token,
    // so requiring a signing key of one would abort the
    // break-glass path over configuration it does not use. That is precisely the
    // #331 class, and making a NEW guard eager is how it would come back; this is
    // why #510's fix belongs with #347 rather than before it.
    //
    // OneShotVerbMinimalConfigTests pins it from the other side: its environment
    // carries no Jwt:* at all, so a verb that started demanding one goes red.
    internal static string EnsureUsablePublicKey(IConfiguration configuration, ProcessRole role)
    {
        var publicKeyPem = configuration["Jwt:PublicKeyPem"];
        if (role is not ProcessRole.Serving)
            return publicKeyPem ?? string.Empty;

        // BOTH keys, because both fail the same way and only one of them was ever
        // looked at here. The private key is read per-request by JwtTokenService
        // and StepUpGrantToken, so a corrupt one boots green and then 500s the
        // login it is needed for — the same defect as the public key, one file
        // over.
        EnsureUsable("Jwt:PublicKeyPem", publicKeyPem);
        EnsureUsable("Jwt:PrivateKeyPem", configuration["Jwt:PrivateKeyPem"]);
        return PemKey.Normalize(publicKeyPem!);
    }

    private static void EnsureUsable(string key, string? pem)
    {
        // IsNullOrWhiteSpace, not `?? throw`: the shipped appsettings.json carries
        // an EMPTY string for both keys, so a null check is unreachable in any
        // real deployment and the guard was decorative (#510).
        if (string.IsNullOrWhiteSpace(pem))
            throw new InvalidOperationException(
                $"{key} is not configured. The API cannot sign or validate tokens without it, "
                + "so it refuses to start rather than accept traffic it must reject.");

        using var rsa = RSA.Create();
        try
        {
            rsa.ImportFromPem(PemKey.Normalize(pem));
        }
        catch (Exception ex) when (ex is ArgumentException or CryptographicException)
        {
            // Named, and at BOOT. Previously this surfaced per-request from inside
            // the AddJwtBearer delegate: /health/ready stayed green, the container
            // HEALTHCHECK passed, and every authenticated request 500'd — an
            // orchestrator saw a healthy instance that rejected every login.
            throw new InvalidOperationException(
                $"{key} is not a usable PEM key: {ex.Message}", ex);
        }
    }
}
