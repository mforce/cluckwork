using System.Diagnostics;
using Cluckwork.Api.Hosting;
using Cluckwork.Api.IntegrationTests.Infrastructure;

namespace Cluckwork.Api.IntegrationTests;

// #347 — a SERVING-process boot guard must never abort a ONE-SHOT verb.
//
// This is the #331 shape, generalised. #331: the #316 OTLP endpoint validation
// ran at service registration, before CliDispatcher, so a plaintext endpoint
// killed `recover-admin` with SIGABRT 134 — the break-glass verb, the one that
// has to work when everything else is broken, taken out by a guard that exists
// for the serving process.
//
// ── Why the structure below is a TABLE and not a list of arms ──────────────
//
// Two earlier versions of this test had the same defect, which is what decided
// the shape. Both asserted "the boot died naming ONE OF these guards", and in
// both cases the guards run in a fixed order, so the later ones were never
// reached and their disjunct was dead:
//
//   v1: three guards, one disjunction. #316 is validated during SERVICE
//       REGISTRATION, ahead of ServingBootGuards, so the boot ALWAYS died there
//       and #260/#319 were never proven hostile at all.
//   v2: added an arm satisfying #316 — and repeated the mistake one level down.
//       EnsureServingConfiguration calls #260 then #319 unconditionally, so the
//       boot always died at #260 and the `AllowedHosts` disjunct was dead. A
//       mutant deleting the #319 call entirely survived every arm.
//
// AGENTS.md: two misses of the same shape mean the METHOD is wrong — prefer
// "walk everything, exclude deliberately" over "list what I thought of". So
// there is no list of arms here. Every serving-only guard is a row, and the
// suite derives one arm per row: violate exactly THAT guard, satisfy every
// other, and require the boot to die naming that guard AND NOT naming any
// other. Ordering between guards then cannot hide anything, because no arm ever
// has two violations to choose between. Adding a fourth guard is a row.
// One Postgres for the whole class. The one-shot arms run `migrate` per guard —
// the first applies the schema, the rest converge on "already current" — so the
// alternative was a container per row for no added coverage, and every container
// is another chance to hit Docker flake on CI.
public sealed class ServingGuardDatabaseFixture : IAsyncLifetime
{
    private readonly SharedPostgresDatabase _container = new SharedPostgresDatabase();

    public string ConnectionString => _container.GetConnectionString();

    public Task InitializeAsync() => _container.StartAsync();

    public Task DisposeAsync() => _container.DisposeAsync().AsTask();
}

// #794 — a migrated database holding one unencrypted Data Protection key. Only this class
// uses it, so the static the guard table reads has exactly one owner.
public sealed class PlaintextKeyDatabaseFixture : IAsyncLifetime
{
    private readonly SharedPostgresDatabase _database = new SharedPostgresDatabase(migrated: true);

    internal static string? ConnectionString { get; private set; }

    public async Task InitializeAsync()
    {
        await _database.StartAsync();
        ConnectionString = _database.GetConnectionString();
        await using var connection = new Npgsql.NpgsqlConnection(ConnectionString);
        await connection.OpenAsync();
        await using var insert = new Npgsql.NpgsqlCommand(
            "INSERT INTO \"DataProtectionKeys\" (\"FriendlyName\", \"Xml\") VALUES ('plaintext', @xml)", connection);
        insert.Parameters.AddWithValue("xml", PlaintextKeyXml);
        await insert.ExecuteNonQueryAsync();
    }

    // The shape the framework writes with no XML encryptor; the value is not real key material.
    private const string PlaintextKeyXml =
        "<key id=\"00000000-0000-0000-0000-000000000794\" version=\"1\"><descriptor><descriptor>"
        + "<masterKey p4:requiresEncryption=\"true\" xmlns:p4=\"http://schemas.asp.net/2015/03/dataProtection\">"
        + "<value>not-a-real-key</value></masterKey></descriptor></descriptor></key>";

    public Task DisposeAsync() => _database.DisposeAsync().AsTask();
}

public sealed class ProcessRoleGuardTests(ServingGuardDatabaseFixture database)
    : IClassFixture<ServingGuardDatabaseFixture>, IClassFixture<PlaintextKeyDatabaseFixture>
{
    private readonly ServingGuardDatabaseFixture _database = database;
    private static readonly string ApiDllPath = typeof(Program).Assembly.Location;

    // Arm 1 applies a full schema to a fresh database. The serving arms are
    // expected to die during boot, before any DB connection or Kestrel bind, so
    // they get a much shorter bound — a serving start that does NOT die is the
    // failure those arms look for, and waiting 120s to discover it is pure delay.
    private static readonly TimeSpan MigrateTimeout = TimeSpan.FromSeconds(120);
    private static readonly TimeSpan ServingBootTimeout = TimeSpan.FromSeconds(45);

    // The serving arms never reach a database — see the call site.
    private const string UnreachableDatabase =
        "Host=127.0.0.1;Port=1;Database=none;Username=none;Password=none;Timeout=3;Command Timeout=3";

    // A Production SERVING boot must reject each of these, and none of them has
    // any bearing on what a one-shot verb does.
    //
    // Violate is what BREAKS the guard; Satisfy is the minimum that clears it.
    // For #260 the violation is the ABSENCE of configuration, which is exactly
    // why this suite builds the child environment from scratch (see Start): an
    // inherited value would silently satisfy it and no assertion would notice.
    private sealed record ServingGuard(
        string Issue,
        string MessageToken,
        Action<ProcessStartInfo> Violate,
        Action<ProcessStartInfo> Satisfy,
        string? FailureFamily = null);

    private static readonly ServingGuard[] ServingOnlyGuards =
    [
        // #316 — plaintext OTLP in Production exposes telemetry and Otlp:Headers
        // credentials in transit. Satisfied by acknowledging the plaintext peer,
        // which keeps the endpoint set so the same code path still runs.
        new("#316 endpoint", "Otlp:Endpoint",
            Violate: psi =>
            {
                psi.Environment["Otlp__Endpoint"] = "http://collector.invalid:4317";
                // Must REMOVE, not merely not-set: the "#316 binding" row below
                // keys on the same setting and its Satisfy runs first, so leaving
                // it would acknowledge the plaintext endpoint and un-violate this
                // row. Second instance of that hazard in this table; the first is
                // the TrustedProxies pair.
                psi.Environment.Remove("Otlp__AllowInsecureEndpoint");
            },
            Satisfy: psi =>
            {
                psi.Environment["Otlp__Endpoint"] = "http://collector.invalid:4317";
                psi.Environment["Otlp__AllowInsecureEndpoint"] = "true";
            }),

        // A SECOND violation of the same subsystem, and its own row because it
        // had its own role behaviour: ParseProtocol sat OUTSIDE the role-checked
        // catch, so `Otlp:Protocol=bogus` killed `recover-admin` with SIGABRT 134
        // — #331 alive in a second form, three lines above its own fix, and the
        // #331 regression test stepped over it by setting a valid protocol
        // alongside the bad endpoint it was testing. One row per VIOLATION, not
        // per subsystem, is what makes that visible.
        new("#316 protocol", "Otlp:Protocol must be",
            Violate: psi => psi.Environment["Otlp__Protocol"] = "not-a-protocol",
            Satisfy: psi => psi.Environment["Otlp__Protocol"] = "grpc"),

        // A THIRD violation of the same subsystem: the config BINDING, which
        // throws from Get<OtlpOptions>() before any validator runs. Rows are per
        // violation and not per subsystem precisely because each of these three
        // was, at some point in this PR's review, outside the role boundary while
        // the others were inside it.
        // Token includes the binder's quoting (`at 'Otlp:…'`) on purpose: the
        // plain key name is NOT discriminating, because the #316 endpoint guard's
        // own message tells the operator to "set Otlp:AllowInsecureEndpoint=true".
        // The first attempt used the bare key and the endpoint arm went red on the
        // negative assertion — which is the assertion earning its place.
        new("#316 binding", "at 'Otlp:AllowInsecureEndpoint'",
            Violate: psi => psi.Environment["Otlp__AllowInsecureEndpoint"] = "not-a-boolean",
            Satisfy: psi => psi.Environment["Otlp__AllowInsecureEndpoint"] = "true"),

        // #565 — standard OTLP variables form the alternative complete transport
        // profile when no canonical key is present. Every violation clears every
        // canonical transport key LAST, after the pre-existing #316 rows had a
        // chance to satisfy themselves, so the standard profile is the one the
        // resolver and role boundary actually validate.
        new("#565 standard endpoint", "Otlp:Endpoint must be an absolute http(s) URI",
            Violate: psi =>
            {
                RemoveCanonicalOtlpTransport(psi);
                psi.Environment[OtlpConfigurationResolver.StandardEndpointKey] = "not a uri";
            },
            Satisfy: RemoveStandardOtlpTransport,
            FailureFamily: "#316 endpoint"),

        new("#565 standard protocol", "Otlp:Protocol must be",
            Violate: psi =>
            {
                RemoveCanonicalOtlpTransport(psi);
                psi.Environment[OtlpConfigurationResolver.StandardEndpointKey] = "https://collector.invalid:4317";
                psi.Environment[OtlpConfigurationResolver.StandardProtocolKey] = "not-a-protocol";
            },
            Satisfy: RemoveStandardOtlpTransport,
            FailureFamily: "#316 protocol"),

        new("#565 standard plaintext", "Production OTLP export requires an https Otlp:Endpoint",
            Violate: psi =>
            {
                RemoveCanonicalOtlpTransport(psi);
                psi.Environment.Remove("Otlp__AllowInsecureEndpoint");
                psi.Environment[OtlpConfigurationResolver.StandardEndpointKey] = "http://collector.invalid:4317";
            },
            Satisfy: psi =>
            {
                RemoveStandardOtlpTransport(psi);
                psi.Environment[OtlpConfigurationResolver.StandardEndpointKey] = "https://collector.invalid:4317";
            },
            FailureFamily: "#316 endpoint"),

        // #260 — an empty trusted-proxy list silently makes HSTS inert and
        // collapses the per-IP login limiter to one global bucket.
        new("#260 empty", "RateLimiting:TrustedProxies is empty",
            // Removes rather than simply not-setting: the "#260 malformed" row
            // below keys on the SAME setting, so its Satisfy would otherwise
            // supply a valid value and quietly un-violate this row. Violations are
            // applied after every Satisfy for exactly this reason (see Start).
            Violate: psi => psi.Environment.Remove("RateLimiting__TrustedProxies__0"),
            Satisfy: psi => psi.Environment["RateLimiting__TrustedProxies__0"] = "10.0.0.0/8"),

        // The same key MALFORMED, which used to be classified the opposite way
        // from the same key being empty: empty was correctly serving-only, while
        // a bad CIDR threw from RateLimitingOptions.Validate at registration and
        // took out every verb.
        new("#260 malformed", "is not a valid CIDR network",
            Violate: psi => psi.Environment["RateLimiting__TrustedProxies__0"] = "not-a-cidr",
            Satisfy: psi => psi.Environment["RateLimiting__TrustedProxies__0"] = "10.0.0.0/8"),

        // The config BINDING for this section, which throws from Get<T>() before
        // any validator runs — the same third-violation shape as "#316 binding".
        new("rate-limit binding", "RateLimiting:Login:PermitLimit' to type",
            Violate: psi => psi.Environment["RateLimiting__Login__PermitLimit"] = "not-a-number",
            Satisfy: psi => psi.Environment["RateLimiting__Login__PermitLimit"] = "5"),

        // The rest of RateLimitingOptions.Validate, one row per CHECK rather than
        // one per helper: ValidateWindow and ValidateConcurrency each enforce two
        // different things, and a row per helper would leave one of each pair
        // authoritative for nothing.
        new("window permits", "RateLimiting:Login:PermitLimit must be greater than 0",
            Violate: psi => psi.Environment["RateLimiting__Login__PermitLimit"] = "0",
            Satisfy: psi => psi.Environment["RateLimiting__Login__PermitLimit"] = "5"),

        new("window seconds", "RateLimiting:Login:WindowSeconds must be greater than 0",
            Violate: psi => psi.Environment["RateLimiting__Login__WindowSeconds"] = "0",
            Satisfy: psi => psi.Environment["RateLimiting__Login__WindowSeconds"] = "60"),

        new("#311 permits", "RateLimiting:ReportsConcurrency:PermitLimit must be greater than 0",
            Violate: psi => psi.Environment["RateLimiting__ReportsConcurrency__PermitLimit"] = "0",
            Satisfy: psi => psi.Environment["RateLimiting__ReportsConcurrency__PermitLimit"] = "2"),

        new("#311 queue", "ReportsConcurrency:QueueLimit must be 0",
            Violate: psi => psi.Environment["RateLimiting__ReportsConcurrency__QueueLimit"] = "5",
            Satisfy: psi => psi.Environment["RateLimiting__ReportsConcurrency__QueueLimit"] = "0"),

        // #319 — a wildcard AllowedHosts turns Host-header filtering off, so a
        // forged Host is accepted.
        new("#319", "AllowedHosts is missing, blank, or wildcard",
            Violate: psi => psi.Environment["AllowedHosts"] = "*",
            Satisfy: psi => psi.Environment["AllowedHosts"] = "cluckwork-test.example"),

        // The two ValidateOnStart upload caps. Serving-only for a different
        // REASON than the three above — not a role check but a mechanism:
        // .ValidateOnStart() fires from Host.StartAsync, and CliDispatcher
        // operates on the BUILT host without ever starting it. They behave
        // correctly today and are rows precisely because nothing said so: convert
        // either to an eager check inside AddFarmModule — the shape #316
        // had — and it aborts every verb while the rest of this suite stays green.
        // The first derivation missed both because it walked `IsProduction` and
        // explicit `throw` sites, which is "list what I thought of" one
        // abstraction level up. ServingGuardCoverageTests now enumerates them.
        // #510, folded in here because its fix DEPENDS on this PR's mechanism:
        // making the JWT key check eager without a role scope would have been a
        // brand-new instance of the #331 class, in the most security-sensitive
        // file of the set. Four rows because there are four violations — each key
        // can be missing or unusable, and only one of the four ever failed the
        // boot before.
        //
        // Satisfy supplies a real generated pair (see Start); these rows break one
        // half of it at a time.
        new("#510 public missing", "Jwt:PublicKeyPem is not configured",
            Violate: psi => psi.Environment["Jwt__PublicKeyPem"] = "   ",
            Satisfy: psi => psi.Environment["Jwt__PublicKeyPem"] = TestJwtKeys.PublicKeyPem),

        new("#510 public unusable", "Jwt:PublicKeyPem is not a usable PEM key",
            Violate: psi => psi.Environment["Jwt__PublicKeyPem"] =
                "-----BEGIN PUBLIC KEY-----\\nnot-base64\\n-----END PUBLIC KEY-----",
            Satisfy: psi => psi.Environment["Jwt__PublicKeyPem"] = TestJwtKeys.PublicKeyPem),

        new("#510 private missing", "Jwt:PrivateKeyPem is not configured",
            Violate: psi => psi.Environment["Jwt__PrivateKeyPem"] = "   ",
            Satisfy: psi => psi.Environment["Jwt__PrivateKeyPem"] = TestJwtKeys.PrivateKeyPem),

        new("#510 private unusable", "Jwt:PrivateKeyPem is not a usable PEM key",
            Violate: psi => psi.Environment["Jwt__PrivateKeyPem"] =
                "-----BEGIN PRIVATE KEY-----\\nnot-base64\\n-----END PRIVATE KEY-----",
            Satisfy: psi => psi.Environment["Jwt__PrivateKeyPem"] = TestJwtKeys.PrivateKeyPem),

        // #794 — the key-ring certificate. Three rows for the three violations:
        // absent, unparseable, and a parseable non-RSA key the XML encryptor
        // cannot use.
        new("#794 missing", "DataProtection:CertificatePem and DataProtection:PrivateKeyPem are not configured",
            Violate: psi =>
            {
                psi.Environment.Remove("DataProtection__CertificatePem");
                psi.Environment.Remove("DataProtection__PrivateKeyPem");
            },
            Satisfy: SatisfyDataProtectionCertificate),

        new("#794 unusable", "are not a usable certificate and matching private key",
            Violate: psi => psi.Environment["DataProtection__CertificatePem"] =
                "-----BEGIN CERTIFICATE-----\\nnot-base64\\n-----END CERTIFICATE-----",
            Satisfy: SatisfyDataProtectionCertificate),

        new("#794 not RSA", "DataProtection:PrivateKeyPem is not an RSA key",
            Violate: psi =>
            {
                psi.Environment["DataProtection__CertificatePem"] = TestDataProtectionCertificate.EcdsaCertificatePem;
                psi.Environment["DataProtection__PrivateKeyPem"] = TestDataProtectionCertificate.EcdsaPrivateKeyPem;
            },
            Satisfy: SatisfyDataProtectionCertificate),

        // #1338 — satisfied by a usable previous certificate that has already expired, so every
        // other row, the plaintext-key row included, runs with one configured. A certificate
        // without its key would boot and then be skipped by every read, so a blank key is its
        // own row beside the unparseable certificate.
        new("#1338 previous unusable", "DataProtection:PreviousCertificates:0 is not a usable certificate and matching private key",
            Violate: psi => SetPreviousCertificate(psi,
                "-----BEGIN CERTIFICATE-----\\nnot-base64\\n-----END CERTIFICATE-----",
                TestDataProtectionCertificate.PreviousPrivateKeyPem),
            Satisfy: SatisfyPreviousCertificate,
            FailureFamily: "#1338 previous unusable"),

        new("#1338 previous key missing", "DataProtection:PreviousCertificates:0 is not a usable certificate and matching private key",
            Violate: psi => SetPreviousCertificate(psi, TestDataProtectionCertificate.PreviousCertificatePem, "   "),
            Satisfy: SatisfyPreviousCertificate,
            FailureFamily: "#1338 previous unusable"),

        // The likeliest slip when two pairs are moved by hand: one certificate, the other's key.
        new("#1338 previous key mismatched", "DataProtection:PreviousCertificates:0 is not a usable certificate and matching private key",
            Violate: psi => SetPreviousCertificate(psi,
                TestDataProtectionCertificate.PreviousCertificatePem, TestDataProtectionCertificate.PrivateKeyPem),
            Satisfy: SatisfyPreviousCertificate,
            FailureFamily: "#1338 previous unusable"),

        new("#1338 previous not RSA", "DataProtection:PreviousCertificates:0 is not an RSA key",
            Violate: psi => SetPreviousCertificate(psi,
                TestDataProtectionCertificate.EcdsaCertificatePem, TestDataProtectionCertificate.EcdsaPrivateKeyPem),
            Satisfy: SatisfyPreviousCertificate),

        new("#1338 previous is current", "DataProtection:PreviousCertificates:0 is the current certificate",
            Violate: psi => SetPreviousCertificate(psi,
                TestDataProtectionCertificate.CertificatePem, TestDataProtectionCertificate.PrivateKeyPem),
            Satisfy: SatisfyPreviousCertificate),

        // #794 — the only row that needs a database. It runs at host start, after every other
        // guard including ValidateOnStart, so every other row's boot dies before reaching it.
        new("#794 plaintext key", "Data Protection key(s) stored without encryption (key id: 00000000-0000-0000-0000-000000000794)",
            Violate: psi => psi.Environment["ConnectionStrings__Default"] =
                PlaintextKeyDatabaseFixture.ConnectionString!,
            Satisfy: _ => { }),

        // Each cap is TWO rows, not one. Both validators have a floor branch
        // (<= 0) and a distinct CEILING branch (> the domain constant), and the
        // first version violated only the floor — so deleting either ceiling
        // check left every arm green. That is the one-row-per-violation rule
        // broken inside the table that states it (#347 review round 5, codex).
        // The ceiling token carries the violated VALUE, so the two rows for one
        // setting cannot satisfy each other's negative assertion.
        new("FarmLogo floor", "FarmLogo:MaxUploadBytes must be greater than zero",
            Violate: psi => psi.Environment["FarmLogo__MaxUploadBytes"] = "0",
            Satisfy: psi => psi.Environment["FarmLogo__MaxUploadBytes"] = "2097152"),

        // ImageSanitizer.MaxByteLengthCeiling is 5 MiB — one byte over it.
        new("FarmLogo ceiling", "FarmLogo:MaxUploadBytes (5242881) cannot exceed",
            Violate: psi => psi.Environment["FarmLogo__MaxUploadBytes"] = "5242881",
            Satisfy: psi => psi.Environment["FarmLogo__MaxUploadBytes"] = "2097152"),

        new("FarmBanner floor", "FarmBanner:MaxUploadBytes must be greater than zero",
            Violate: psi => psi.Environment["FarmBanner__MaxUploadBytes"] = "0",
            Satisfy: psi => psi.Environment["FarmBanner__MaxUploadBytes"] = "5242880"),

        // ImageSanitizer.MaxBannerByteLengthCeiling is 15 MiB — one byte over it.
        new("FarmBanner ceiling", "FarmBanner:MaxUploadBytes (15728641) cannot exceed",
            Violate: psi => psi.Environment["FarmBanner__MaxUploadBytes"] = "15728641",
            Satisfy: psi => psi.Environment["FarmBanner__MaxUploadBytes"] = "5242880"),

        // #543 — a set-but-malformed SharedState Redis connection string must
        // fail a serving boot (not silently run single-instance in-process).
        // Blank satisfies it (Option B), so Satisfy REMOVES the key. Violate
        // uses options-without-an-endpoint, which parses but names no host.
        new("#543 shared-state", "SharedState:Redis:ConnectionString is set but not a valid",
            Violate: psi => psi.Environment["SharedState__Redis__ConnectionString"] = "abortConnect=false",
            Satisfy: psi => psi.Environment.Remove("SharedState__Redis__ConnectionString")),

        // #798 — Production runs the authorization server, which needs its public URL.
        new("#798 issuer missing", "OAuth:Issuer is not configured",
            Violate: psi => psi.Environment.Remove("OAuth__Issuer"),
            Satisfy: SatisfyOAuthIssuer),

        new("#798 issuer not https", "OAuth:Issuer must be an absolute https URL",
            Violate: psi => psi.Environment["OAuth__Issuer"] = "http://farm.example/",
            Satisfy: SatisfyOAuthIssuer),

        // #1278 — the enrolled-session cap is read only by refresh. Unset is the
        // default of 30 days, so Satisfy removes the key.
        new("#1278 session cap", "Auth:EnrolledSessionMaxDays must be a whole number from 1 to 365",
            Violate: psi => psi.Environment["Auth__EnrolledSessionMaxDays"] = "0",
            Satisfy: psi => psi.Environment.Remove("Auth__EnrolledSessionMaxDays")),

        // #1281 — only the Owner two-factor gate reads the grace. Unset is the
        // default of 14 days, so Satisfy removes the key.
        new("#1281 owner grace", "TwoFactor:OwnerGraceDays must be a whole number from 1 to 365",
            Violate: psi => psi.Environment["TwoFactor__OwnerGraceDays"] = "0",
            Satisfy: psi => psi.Environment.Remove("TwoFactor__OwnerGraceDays")),

        // #1281 — the Owner two-factor switch. Unset is on, so Satisfy removes the key.
        new("#1281 owner requirement", "TwoFactor:RequireForOwners must be true or false",
            Violate: psi => psi.Environment["TwoFactor__RequireForOwners"] = "yes",
            Satisfy: psi => psi.Environment.Remove("TwoFactor__RequireForOwners")),

        // #1284 — the passkey origins. Unset is off, so Satisfy removes the key.
        new("#1284 passkey origins as one value", "Passkeys:Origins must be a list",
            Violate: psi => psi.Environment["Passkeys__Origins"] = "https://farm.example",
            Satisfy: psi => psi.Environment.Remove("Passkeys__Origins")),

        new("#1284 passkey origin shape", "Passkeys:Origins:0 must be an origin",
            Violate: psi => psi.Environment["Passkeys__Origins__0"] = "https://farm.example/path",
            Satisfy: psi => psi.Environment.Remove("Passkeys__Origins__0")),

        new("passkey origin at an IP address", "Passkeys:Origins:0 must name its host by a DNS name",
            Violate: psi => psi.Environment["Passkeys__Origins__0"] = "https://192.0.2.10",
            Satisfy: psi => psi.Environment.Remove("Passkeys__Origins__0")),

        new("#1284 passkey origin scheme", "Passkeys:Origins:0 must use https",
            Violate: psi => psi.Environment["Passkeys__Origins__0"] = "http://farm.example",
            Satisfy: psi => psi.Environment.Remove("Passkeys__Origins__0")),

        new("#1284 passkey origin host", "Passkeys:Origins:0 names the host",
            Violate: psi => psi.Environment["Passkeys__Origins__0"] = "https://not-listed.example",
            Satisfy: psi => psi.Environment.Remove("Passkeys__Origins__0")),

        // Two entries at one host; the host is the one #319's Satisfy lists.
        new("#1284 passkey origins at one host", "both name the host",
            Violate: psi =>
            {
                psi.Environment["Passkeys__Origins__0"] = "https://cluckwork-test.example";
                psi.Environment["Passkeys__Origins__1"] = "https://cluckwork-test.example:8443";
            },
            Satisfy: psi =>
            {
                psi.Environment.Remove("Passkeys__Origins__0");
                psi.Environment.Remove("Passkeys__Origins__1");
            }),
    ];

    private static void SatisfyOAuthIssuer(ProcessStartInfo psi) =>
        psi.Environment["OAuth__Issuer"] = "https://farm.example/";

    // Exposed so ServingGuardCoverageTests can hold this table against the source
    // it claims to enumerate — without that, deleting a row silently deletes an
    // arm and the suite stays green (#347 review round 3).
    internal static IReadOnlyList<string> CoveredGuardTokens =>
        [.. ServingOnlyGuards.Select(g => g.MessageToken)];

    // Only these are inherited from the test host. Everything else the child sees
    // is set explicitly below.
    //
    // Built from scratch rather than by stripping known-bad prefixes, because
    // stripping is the same "list what I thought of" method that produced the
    // dead disjuncts above, and it had already sprung three leaks: the strip was
    // Ordinal while Linux env keys are case-sensitive and .NET config keys are
    // not (`ratelimiting__…` survived it), ASPNETCORE_-/DOTNET_-prefixed
    // variables bind to the same config keys with the prefix removed, and
    // `Otlp__` was never stripped at all — so an inherited
    // Otlp__AllowInsecureEndpoint (a documented sim-harness setting) would have
    // silently voided the #316 arm.
    private static readonly string[] InheritedOsVariables =
        ["PATH", "HOME", "DOTNET_ROOT", "TMPDIR", "LANG", "LC_ALL", "USER", "Database__ThrowQueryShapeWarnings"];

    private static void SatisfyDataProtectionCertificate(ProcessStartInfo psi)
    {
        psi.Environment["DataProtection__CertificatePem"] = TestDataProtectionCertificate.CertificatePem;
        psi.Environment["DataProtection__PrivateKeyPem"] = TestDataProtectionCertificate.PrivateKeyPem;
    }

    private static void SatisfyPreviousCertificate(ProcessStartInfo psi) => SetPreviousCertificate(psi,
        TestDataProtectionCertificate.PreviousCertificatePem, TestDataProtectionCertificate.PreviousPrivateKeyPem);

    private static void SetPreviousCertificate(ProcessStartInfo psi, string certificatePem, string privateKeyPem)
    {
        psi.Environment["DataProtection__PreviousCertificates__0__CertificatePem"] = certificatePem;
        psi.Environment["DataProtection__PreviousCertificates__0__PrivateKeyPem"] = privateKeyPem;
    }

    private static void RemoveCanonicalOtlpTransport(ProcessStartInfo psi)
    {
        psi.Environment.Remove("Otlp__Endpoint");
        psi.Environment.Remove("Otlp__Protocol");
        psi.Environment.Remove("Otlp__Headers");
    }

    private static void RemoveStandardOtlpTransport(ProcessStartInfo psi)
    {
        psi.Environment.Remove(OtlpConfigurationResolver.StandardEndpointKey);
        psi.Environment.Remove(OtlpConfigurationResolver.StandardProtocolKey);
        psi.Environment.Remove(OtlpConfigurationResolver.StandardHeadersKey);
    }

    private static Process Start(
        string verb, string connectionString, ServingGuard violate)
    {
        var arguments = verb.Length == 0 ? $"\"{ApiDllPath}\"" : $"\"{ApiDllPath}\" {verb}";
        var psi = new ProcessStartInfo("dotnet", arguments)
        {
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
        };

        psi.Environment.Clear();
        foreach (var name in InheritedOsVariables)
            if (Environment.GetEnvironmentVariable(name) is { } value)
                psi.Environment[name] = value;

        psi.Environment["ASPNETCORE_ENVIRONMENT"] = "Production";
        psi.Environment["ConnectionStrings__Default"] = connectionString;
        psi.Environment["Database__Provider"] = "Postgres";
        // The Testcontainers database is plaintext. The #261/#262 TLS floor
        // applies to BOTH roles by design, so it is opted out of rather than
        // being one of the guards under test — this suite is about role-scoped
        // guards, and the TLS floor deliberately isn't one.
        psi.Environment["Database__AllowInsecureConnection"] = "true";
        psi.Environment["Jwt__Issuer"] = "cluckwork-test";
        psi.Environment["Jwt__Audience"] = "cluckwork-api-test";
        psi.Environment["Jwt__PublicKeyPem"] = TestJwtKeys.PublicKeyPem;
        psi.Environment["Jwt__PrivateKeyPem"] = TestJwtKeys.PrivateKeyPem;
        // An ephemeral port, so a serving arm that wrongly BOOTS cannot collide
        // with anything else on the machine.
        psi.Environment["ASPNETCORE_URLS"] = "http://127.0.0.1:0";

        // Satisfy every OTHER guard first, then violate the target LAST. Two rows
        // key on the same setting (`RateLimiting:TrustedProxies` absent vs
        // malformed), so a Satisfy running afterwards would silently un-violate
        // the row under test — which is how the first version of this pair failed,
        // and it failed loudly, which is the point of the negative assertions.
        foreach (var guard in ServingOnlyGuards.Where(g => !ReferenceEquals(g, violate)))
            guard.Satisfy(psi);
        violate.Violate(psi);

        return Process.Start(psi)!;
    }

    // THE GUARANTEE, per guard. Violating any one of them must not abort the
    // one-shot verb — that is what #331 broke.
    //
    // Per guard rather than all-at-once, and that is not symmetry for its own
    // sake: two rows key on the same setting in mutually exclusive states
    // (`RateLimiting:TrustedProxies` absent vs malformed), so a single combined
    // run structurally CANNOT violate both, and whichever lost would have been
    // covered here by nothing. That is the same dead-disjunct shape one level
    // further out, and it is why the malformed case — a live bug this PR fixes —
    // needs its own run.
    [Theory]
    [MemberData(nameof(EveryServingGuard))]
    public async Task EachServingGuard_DoesNotAbortAOneShotVerb(string issue)
    {
        var guard = ServingOnlyGuards.Single(g => g.Issue == issue);

        var (exitCode, stdout, stderr) = await SeedCommandRunner.RunToCompletionAsync(
            Start("migrate", _database.ConnectionString, violate: guard), MigrateTimeout);

        Assert.True(
            0 == exitCode,
            $"the serving-only guard {issue} aborted the one-shot `migrate` verb — the #331 "
            + $"regression. expected exit 0, got {exitCode}. stdout={stdout} stderr={stderr}");

        // #565's standard-profile transport failures must retain the declared
        // one-shot degradation contract, not merely happen not to abort migrate.
        // Other serving guards do not necessarily use the telemetry boundary, so
        // deliberately do not generalize this assertion across the whole table.
        if (guard.Issue.StartsWith("#565 ", StringComparison.Ordinal))
        {
            Assert.Contains("warning: OTLP export disabled for this command", stderr, StringComparison.Ordinal);
            Assert.Contains(guard.MessageToken, stderr, StringComparison.Ordinal);
        }
    }

    // The other direction, so the arms above are never vacuous for ANY guard.
    //
    // Each case violates exactly one guard and satisfies the rest, then requires
    // the boot to die naming THAT guard and no other. The negative half is what
    // kills the defect two earlier versions of this test shipped: if the guards
    // were reordered, or one stopped firing and a different one caught the boot
    // instead, a "names one of them" assertion would stay green. This cannot.
    public static TheoryData<string> EveryServingGuard()
    {
        var data = new TheoryData<string>();
        foreach (var guard in ServingOnlyGuards)
            data.Add(guard.Issue);
        return data;
    }

    [Theory]
    [MemberData(nameof(EveryServingGuard))]
    public async Task EachServingGuard_AloneFailsAServingBoot(string issue)
    {
        var guard = ServingOnlyGuards.Single(g => g.Issue == issue);

        var (exitCode, stdout, stderr) = await SeedCommandRunner.RunToCompletionAsync(
            // No container here: every one of these guards stops the boot before
            // any database work (Production sets Database:MigrateOnStartup=false),
            // so an unreachable literal is enough — and it is not a weakening,
            // since a process that got far enough to need a database would die
            // without this arm's token and go red on the assertion below.
            Start(string.Empty, UnreachableDatabase, violate: guard),
            ServingBootTimeout,
            $"A serving boot that SUCCEEDS with {issue} violated means {issue} no longer fails a "
            + "Production boot, so the one-shot arm's coverage of it proves nothing.");

        Assert.True(
            exitCode != 0,
            $"{issue} alone did not fail a Production serving boot, so the one-shot arm does not "
            + $"actually exercise it. stdout={stdout} stderr={stderr}");

        Assert.True(
            stderr.Contains(guard.MessageToken, StringComparison.Ordinal),
            $"the serving boot failed with only {issue} violated, but the message does not name it "
            + $"('{guard.MessageToken}'). exit={exitCode} stderr={stderr}");

        // The half that makes this ordering-proof: no OTHER guard may be what
        // stopped the boot, because no other guard is violated.
        foreach (var other in ServingOnlyGuards.Where(g =>
                     !ReferenceEquals(g, guard)
                     && (g.FailureFamily ?? g.Issue) != (guard.FailureFamily ?? guard.Issue)))
            Assert.False(
                stderr.Contains(other.MessageToken, StringComparison.Ordinal),
                $"only {issue} was violated, but the boot failed naming {other.Issue} "
                + $"('{other.MessageToken}') — that guard is firing when it should not, or "
                + $"{issue} is not what stopped the boot. exit={exitCode} stderr={stderr}");
    }
}
