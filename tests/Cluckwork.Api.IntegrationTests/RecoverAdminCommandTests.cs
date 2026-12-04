using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Access.Users;
using System.Diagnostics;
using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Domain.Modules.Farm.Contracts;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Cluckwork.Api.IntegrationTests;

// #265 — the `recover-admin` break-glass command is a real CLI dispatch branch
// in Program.cs (args[0] == "recover-admin"), never exercised by
// WebApplicationFactory (which passes empty args). These spawn the actual built
// Cluckwork.Api.dll as a subprocess — the same binary/entry point an operator
// runs — in the PRODUCTION environment, proving break-glass is deliberately NOT
// env-gated (unlike the demo/simulation seed profiles). Own factory/container:
// the command resets the seeded admin's password, which must not disturb another
// suite that shares a database.
public sealed class RecoverAdminCommandTests : IClassFixture<BreakGlassRecoveryFixture>
{
    private readonly BreakGlassRecoveryFixture _factory;
    private static readonly string ApiDllPath = typeof(Program).Assembly.Location;
    private static readonly TimeSpan SubprocessTimeout = TimeSpan.FromSeconds(60);

    public RecoverAdminCommandTests(BreakGlassRecoveryFixture factory)
    {
        _factory = factory;
        // Forces host startup (idempotent/cached): the base seed must have run so
        // the admin the subprocess recovers already exists in the shared database.
        _ = _factory.Services;
    }

    private Process StartRecoverCommand(
        string arguments, string environment, IDictionary<string, string>? extraEnvironment = null)
    {
        var psi = new ProcessStartInfo("dotnet", $"\"{ApiDllPath}\" recover-admin {arguments}")
        {
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
        };
        psi.Environment["ASPNETCORE_ENVIRONMENT"] = environment;
        psi.Environment["ConnectionStrings__Default"] = _factory.ConnectionString;
        psi.Environment["Database__Provider"] = "Postgres";
        // The Testcontainers DB is plaintext; opt out of the #262 Production TLS floor so
        // recover-admin runs. Only this one: the #260/#319 serving guards check
        // ProcessRole and skip a one-shot verb (#347), and the TLS floor applies
        // to both roles by design.
        psi.Environment["Database__AllowInsecureConnection"] = "true";
        psi.Environment["Jwt__Issuer"] = "cluckwork-test";
        psi.Environment["Jwt__Audience"] = "cluckwork-api-test";
        psi.Environment["Jwt__PublicKeyPem"] = TestJwtKeys.PublicKeyPem;
        psi.Environment["Jwt__PrivateKeyPem"] = TestJwtKeys.PrivateKeyPem;
        foreach (var (key, value) in extraEnvironment ?? new Dictionary<string, string>())
            psi.Environment[key] = value;
        return Process.Start(psi)!;
    }

    private Task<(int ExitCode, string Stdout, string Stderr)> RunAsync(
        string arguments,
        string environment = "Production",
        IDictionary<string, string>? extraEnvironment = null) =>
        SeedCommandRunner.RunToCompletionAsync(
            StartRecoverCommand(arguments, environment, extraEnvironment), SubprocessTimeout);

    // #1274 decision 16: the verb clears an enrolled admin's two-factor, so the
    // printed password signs in with no code, held at the forced change.
    private async Task<EnrolledFactor> EnrolAdminAsync()
    {
        var factor = await _factory.EnrolTwoFactorAsync(_factory.AdminEmail);
        _factory.EnrolledFactors.TryRemove(_factory.AdminEmail, out _);
        return factor;
    }

    private Task<(bool Enabled, bool MustChangePassword, int Rows)> FactorStateAsync(EnrolledFactor factor) =>
        _factory.WithTenantScopeAsync(factor.AccountId, async db => (
            await db.Users.Where(u => u.Id == factor.UserId).Select(u => u.TwoFactorEnabled).SingleAsync(),
            await db.Users.Where(u => u.Id == factor.UserId).Select(u => u.MustChangePassword).SingleAsync(),
            await db.UserTokens.CountAsync(t => t.UserId == factor.UserId && t.LoginProvider == "Cluckwork")));

    [Fact]
    public async Task RecoverAdmin_InProduction_ResetsPassword_PrintsWorkingTemporaryPassword()
    {
        var factor = await EnrolAdminAsync();

        var (exitCode, stdout, stderr) = await RunAsync(
            $"--email {_factory.AdminEmail} --reason integration-drill");

        Assert.True(0 == exitCode, $"expected exit 0, got {exitCode}. stdout={stdout} stderr={stderr}");
        Assert.Contains("Temporary password:", stdout);
        var tempPassword = ExtractTemporaryPassword(stdout);
        // #273 — the actual "never the logger" guarantee, asserted directly:
        // Serilog's own Console sink ALSO writes to this SAME captured stdout
        // stream (running in Production here, this subprocess also legitimately
        // logs the #262 "INSECURE database connection explicitly permitted"
        // warning — a real Serilog line, correctly present, NOT a regression),
        // so a stray password-carrying log line would show up here, not vanish.
        // The precise invariant: the password appears EXACTLY ONCE in the whole
        // capture (the one explicit Console.Out line), and never inside a line
        // that opens with a Serilog outputTemplate "[HH:mm:ss LVL]" bracket.
        Assert.Equal(1, CountOccurrences(stdout, tempPassword));
        Assert.DoesNotContain(
            stdout.Split('\n', StringSplitOptions.RemoveEmptyEntries),
            line => line.TrimStart().StartsWith('[') && line.Contains(tempPassword));

        // The printed one-time password must actually work, and the old one must not.
        using var scope = _factory.Services.CreateScope();
        var idp = scope.ServiceProvider.GetRequiredService<ISessionAuthenticationService>();

        var signedIn = await idp.LoginAsync(SeedDefaults.AccountId, _factory.AdminEmail, tempPassword);
        Assert.True(signedIn.IsSuccess && signedIn.Value is LoginStep.SignedIn,
            "the printed temporary password should log in with no code");
        Assert.True((await idp.LoginAsync(SeedDefaults.AccountId, _factory.AdminEmail, _factory.AdminPassword)).IsFailure,
            "the old seeded password must be rejected after recovery");
        Assert.Equal((false, true, 0), await FactorStateAsync(factor));
    }

    // #589 — recover-admin must print the farm code (a required #532 login
    // input) the same way bootstrap-admin does. Same varied-slug discipline as
    // the bootstrap tests: the expected value is NOT the migration-seeded
    // "default-farm" constant, so a regression that printed a literal would red
    // here. recover-admin reads the slug off the account row inside its own
    // transaction (AdminRecoveryService, no new query). Restored in `finally`
    // because the tests in this class share the fixture's one database.
    [Fact]
    public async Task RecoverAdmin_PrintsTheFarmCodeFromTheAccountRow()
    {
        var variedSlug = "varied-farm-x7q2";
        var originalSlug = await OverrideAccountSlugAsync(variedSlug);
        try
        {
            var (exitCode, stdout, stderr) = await RunAsync(
                $"--email {_factory.AdminEmail} --reason integration-drill");
            Assert.True(0 == exitCode, $"expected exit 0, got {exitCode}. stdout={stdout} stderr={stderr}");
            Assert.Contains($"on farm {variedSlug} ", stdout);
        }
        finally
        {
            // Restore is asserted (rows affected == 1) so the isolation the
            // finally provides is actually verified, not just claimed.
            Assert.Equal(1, await SetAccountSlugAsync(originalSlug));
        }
    }

    // #316 review — the OTLP guard validates during service registration, which
    // runs BEFORE CliDispatcher. Enforcing it for a one-off verb meant a
    // plaintext Otlp:Endpoint aborted recover-admin with an unhandled exception
    // (SIGABRT, exit 134) — an unrelated telemetry setting blocking the
    // break-glass path for a locked-out farm (#265), which is worse than the
    // leak the guard prevents. The verb must run; export is simply disabled.
    [Fact]
    public async Task RecoverAdmin_WithPlaintextOtlpEndpoint_StillRecovers_ExportDisabled()
    {
        var (exitCode, stdout, stderr) = await RunAsync(
            $"--email {_factory.AdminEmail} --reason otlp-guard-drill",
            extraEnvironment: new Dictionary<string, string>
            {
                ["Otlp__Endpoint"] = "http://collector.example:4318",
                ["Otlp__Protocol"] = "grpc",
            });

        Assert.True(0 == exitCode, $"expected exit 0, got {exitCode}. stdout={stdout} stderr={stderr}");
        Assert.Contains("Temporary password:", stdout);
        // Degraded, not silently exporting over plaintext.
        Assert.Contains("OTLP export disabled", stderr);
    }

    [Fact]
    public async Task RecoverAdmin_UnknownEmail_ExitsNonZeroWithClearMessage()
    {
        var (exitCode, _, stderr) = await RunAsync($"--email nobody-{Guid.NewGuid():N}@test.local");

        Assert.Equal(1, exitCode);
        Assert.Contains("Recovery failed", stderr);
    }

    // #450 — recover-admin is documented (docs/runbooks/break-glass-account-recovery.md, #265) to run under the
    // app's least-privilege DML-only runtime role, never the higher-privileged
    // migrator credential — the whole point being that an operator never needs
    // to keep the elevated credential warm just for incident response. Every
    // OTHER test in this class connects with the Testcontainers superuser role,
    // which has DDL regardless of what the command needs, so none of them could
    // have caught #450 (an unconditional Database.MigrateAsync() call that
    // required CREATE on the schema just to read the migrations-history table,
    // verified live against production). This creates an ACTUAL restricted
    // Postgres role — the same USAGE + DML, no CREATE shape the #263 deploy
    // runbook describes for the runtime role — inside the same container, and
    // runs the command against it, so a future regression of the same shape
    // (some other verb picking up an unnecessary migrate/DDL call) fails here
    // instead of only surfacing against a real production database.
    [Fact]
    public async Task RecoverAdmin_UnderALeastPrivilegeDmlOnlyRole_StillRecovers()
    {
        // #1274 G5.3: an enrolled admin, so the verb's delete of the two-factor
        // rows runs under the DML-only role and the verb's own key ring.
        // #1284 G7.9: with two passkeys, so the verb's delete of the passkey
        // rows runs there too.
        var factor = await EnrolAdminAsync();
        await _factory.SeedPasskeysAsync(factor.AccountId, factor.UserId, 2);
        var roleConnectionString = await DmlOnlyRole.CreateConnectionStringAsync(_factory.ConnectionString);

        var (exitCode, stdout, stderr) = await RunAsync(
            $"--email {_factory.AdminEmail} --reason least-privilege-drill",
            extraEnvironment: new Dictionary<string, string>
            {
                ["ConnectionStrings__Default"] = roleConnectionString,
            });

        Assert.True(0 == exitCode, $"expected exit 0, got {exitCode}. stdout={stdout} stderr={stderr}");
        Assert.Contains("Temporary password:", stdout);
        Assert.Equal((false, true, 0), await FactorStateAsync(factor));
        Assert.Equal((0, 0), await _factory.PasskeyStateAsync(factor.AccountId, factor.UserId));
        var details = await _factory.WithTenantScopeAsync(factor.AccountId, db => db.AuditEvents
            .Where(a => a.EntityId == factor.UserId && a.Action == "User.BreakGlassReset")
            .OrderByDescending(a => a.OccurredAtUtc).Select(a => a.DetailsJson).FirstAsync());
        Assert.Equal(2, System.Text.Json.JsonDocument.Parse(details!).RootElement.GetProperty("passkeysRemoved").GetInt32());
        using var scope = _factory.Services.CreateScope();
        var signedIn = await scope.ServiceProvider.GetRequiredService<ISessionAuthenticationService>()
            .LoginAsync(SeedDefaults.AccountId, _factory.AdminEmail, ExtractTemporaryPassword(stdout));
        Assert.True(signedIn.IsSuccess && signedIn.Value is LoginStep.SignedIn,
            "the printed temporary password should sign in with no code and no passkey");
    }

    // #589 — vary the fixture's account Slug (the admin lives on
    // SeedDefaults.AccountId) and restore it, same raw-SQL rationale as the
    // BootstrapAdminCommandTests helpers: a setup path establishing a precondition
    // directly. A production rename goes through rename-account / Account.Rename
    // (#732); this deliberately does not, so the fixture carries no audit row and
    // no Version bump it would then have to account for.
    private async Task<string> OverrideAccountSlugAsync(string newSlug)
    {
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var original = await db.Accounts.IgnoreQueryFilters()
            .Where(a => a.Id == SeedDefaults.AccountId)
            .Select(a => a.Slug)
            .SingleAsync();
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"UPDATE \"Accounts\" SET \"Slug\" = {newSlug} WHERE \"Id\" = {SeedDefaults.AccountId}");
        return original;
    }

    private async Task<int> SetAccountSlugAsync(string slug)
    {
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.Database.ExecuteSqlInterpolatedAsync(
            $"UPDATE \"Accounts\" SET \"Slug\" = {slug} WHERE \"Id\" = {SeedDefaults.AccountId}");
    }

    private static string ExtractTemporaryPassword(string stdout)
    {
        const string marker = "Temporary password:";
        var line = stdout.Split('\n').First(l => l.Contains(marker));
        return line[(line.IndexOf(marker, StringComparison.Ordinal) + marker.Length)..].Trim();
    }

    private static int CountOccurrences(string haystack, string needle)
    {
        var count = 0;
        var index = 0;
        while ((index = haystack.IndexOf(needle, index, StringComparison.Ordinal)) >= 0)
        {
            count++;
            index += needle.Length;
        }
        return count;
    }
}
