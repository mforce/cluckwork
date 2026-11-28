using Cluckwork.Infrastructure.Modules.Access.Identity;
using Microsoft.AspNetCore.Identity;

namespace Cluckwork.Api.Hosting;

internal static class CluckworkPasskeyServiceCollectionExtensions
{
    // #1284 (record 1282 decisions 2, 4, 5): AddIdentityCore registers no
    // passkey handler and Cluckwork has no SignInManager, so the handler is
    // registered here, as its concrete type, and its options are set in
    // code. Only the serving host runs a ceremony, so the origin check is
    // serving-only, and a one-shot verb never reads the list.
    public static void AddCluckworkPasskeys(
        this IServiceCollection services, IConfiguration configuration, IHostEnvironment environment, ProcessRole role)
    {
        services.AddOptions<PasskeyOptions>().Bind(configuration.GetSection(PasskeyOptions.SectionName));
        if (role is ProcessRole.Serving)
        {
            EnsurePasskeyOrigins(configuration, environment);
            services.AddHostedService<PasskeysOffWarning>();
        }
        services.AddOptions<IdentityPasskeyOptions>().Configure<Microsoft.Extensions.Options.IOptions<PasskeyOptions>>((options, origins) =>
        {
            options.AttestationConveyancePreference = "none";
            options.UserVerificationRequirement = "required";
            // Sign-in with a blank farm code and autofill need a discoverable credential.
            options.ResidentKeyRequirement = "required";
            options.ValidateOrigin = origins.Value.AcceptsAsync;
        });
        services.AddScoped<PasskeyHandler<ApplicationUser>>();
        services.AddPasskeyCredentials();
    }

    // #1282 decision 5: every Passkeys:Origins entry is an https origin (an
    // http://localhost one in Development only), with no path, query, fragment,
    // user info or wildcard, at a DNS name (WebAuthn refuses an IP address as
    // the relying party ID) that AllowedHosts lists (localhost counts as
    // listed in Development, as host filtering admits it) and no other entry
    // names. Unset or empty is off, and passes. A single value instead of a list binds no origin, so it
    // is refused rather than leaving passkeys silently off.
    internal static void EnsurePasskeyOrigins(IConfiguration configuration, IHostEnvironment environment)
    {
        var section = configuration.GetSection($"{PasskeyOptions.SectionName}:{nameof(PasskeyOptions.Origins)}");
        if (!string.IsNullOrEmpty(section.Value))
            throw new InvalidOperationException(
                $"{section.Path} must be a list ({section.Path}:0, {section.Path}:1 and so on), and '{section.Value}' is a single value.");

        // In Development host filtering's localhost counts as listed; elsewhere
        // an origin's host must be in AllowedHosts itself.
        var allowedHosts = (configuration["AllowedHosts"] ?? string.Empty)
            .Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        var admittedHosts = environment.IsDevelopment()
            ? CluckworkEdgeSecurityServiceCollectionExtensions.AdmittedHosts(allowedHosts)
            : [.. allowedHosts];
        var hosts = new Dictionary<string, IConfigurationSection>(StringComparer.OrdinalIgnoreCase);
        foreach (var entry in section.GetChildren())
        {
            var value = entry.Value ?? string.Empty;
            if (PasskeyOptions.ParseOrigin(value) is not { } origin)
                throw new InvalidOperationException(
                    $"{entry.Path} must be an origin: a scheme, a host and an optional port, and '{value}' is not.");
            // Uri reads "192.0.2.10." as a DNS name; a browser reads it as the address.
            var host = origin.Host.EndsWith('.') ? origin.Host[..^1] : origin.Host;
            if (origin.HostNameType != UriHostNameType.Dns || Uri.CheckHostName(host) != UriHostNameType.Dns)
                throw new InvalidOperationException(
                    $"{entry.Path} must name its host by a DNS name, and '{value}' names an IP address, which WebAuthn refuses.");
            if (origin.Scheme != Uri.UriSchemeHttps
                && !(origin.Scheme == Uri.UriSchemeHttp && origin.Host == "localhost" && environment.IsDevelopment()))
                throw new InvalidOperationException(
                    $"{entry.Path} must use https (http://localhost in Development only), and '{value}' does not.");
            if (!admittedHosts.Any(h => h == "*" || string.Equals(h, origin.Host, StringComparison.OrdinalIgnoreCase)
                    || (h.StartsWith("*.", StringComparison.Ordinal) && origin.Host.EndsWith(h[1..], StringComparison.OrdinalIgnoreCase))))
                throw new InvalidOperationException(
                    $"{entry.Path} names the host '{origin.Host}', which AllowedHosts does not list.");
            // IsOnFor needs exactly one origin per host, or that host stays off.
            if (!hosts.TryAdd(origin.Host, entry))
                throw new InvalidOperationException(
                    $"{entry.Path} ('{value}') and {hosts[origin.Host].Path} ('{hosts[origin.Host].Value}') both name the host '{origin.Host}'. Passkeys work at a host only when one origin names it.");
        }
    }
}
