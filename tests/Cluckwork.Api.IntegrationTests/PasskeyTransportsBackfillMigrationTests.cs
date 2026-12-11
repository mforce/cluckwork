using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Infrastructure.Modules.Access.Identity;
using Cluckwork.Infrastructure.Persistence;
using Cluckwork.Infrastructure.Persistence.Interceptors;
using Cluckwork.Infrastructure.Providers;
using Cluckwork.Infrastructure.Providers.Postgres;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;

namespace Cluckwork.Api.IntegrationTests;

// Data-migration guard for BackfillNullPasskeyTransports (dotnet/efcore#38454,
// GHSA-47j5-f64q-w7xc): migrates by name to the previous migration, seeds rows
// with JSON null, absent, and populated Transports via raw SQL, migrates
// forward, and reads every row through Identity 10.0.16's UserStore.GetPasskeysAsync.
public sealed class PasskeyTransportsBackfillMigrationTests
{
    private const string PreviousMigrationId = "20261128061928_DropRedundantPasskeyUserForeignKey";
    private const string DefaultAccountId = "0000000a-0000-0000-0000-000000000001";
    private const string UserId = "0000000a-0000-0000-0000-000000001570";

    private static AppDbContext BuildContext(string connectionString)
    {
        var options = new DbContextOptionsBuilder<AppDbContext>();
        new PostgresDbContextConfigurator().Configure(options, connectionString, new DatabaseResilienceOptions());
        options.AddInterceptors(new TenantStampInterceptor(new TenantContext()));
        return new AppDbContext(options.Options, new TenantContext(), new FlockScope());
    }

    private const string InsertUserSql = $"""
        INSERT INTO "AspNetUsers" (
            "Id", "AccountId", "UserName", "NormalizedUserName",
            "Email", "NormalizedEmail",
            "PasswordHash", "SecurityStamp", "ConcurrencyStamp", "MustChangePassword",
            "EmailConfirmed", "PhoneNumberConfirmed", "TwoFactorEnabled", "LockoutEnabled",
            "AccessFailedCount", "PasskeyCount")
        VALUES (
            '{UserId}'::uuid, '{DefaultAccountId}'::uuid,
            'passkey-backfill@example.com', 'PASSKEY-BACKFILL@EXAMPLE.COM',
            'passkey-backfill@example.com', 'PASSKEY-BACKFILL@EXAMPLE.COM',
            'hash-placeholder', 'stamp-placeholder', 'stamp-placeholder', false,
            false, false, false, true, 0, 3);
        """;

    private const string InsertPasskeysSql = $$"""
        INSERT INTO "AspNetUserPasskeys" ("CredentialId", "UserId", "AccountId", "Data")
        VALUES
            ('\x0101'::bytea, '{{UserId}}'::uuid, '{{DefaultAccountId}}'::uuid,
             '{"Name":"null-transports","CreatedAt":"2026-12-10T00:00:00+00:00","PublicKey":"AQ==","SignCount":0,"Transports":null,"IsUserVerified":true,"IsBackupEligible":true,"IsBackedUp":true,"AttestationObject":"AQ==","ClientDataJson":"e30="}'::jsonb),
            ('\x0202'::bytea, '{{UserId}}'::uuid, '{{DefaultAccountId}}'::uuid,
             '{"Name":"missing-transports","CreatedAt":"2026-12-10T00:00:00+00:00","PublicKey":"AQ==","SignCount":0,"IsUserVerified":true,"IsBackupEligible":true,"IsBackedUp":true,"AttestationObject":"AQ==","ClientDataJson":"e30="}'::jsonb),
            ('\x0303'::bytea, '{{UserId}}'::uuid, '{{DefaultAccountId}}'::uuid,
             '{"Name":"populated-transports","CreatedAt":"2026-12-10T00:00:00+00:00","PublicKey":"AQ==","SignCount":0,"Transports":["internal","hybrid"],"IsUserVerified":true,"IsBackupEligible":true,"IsBackedUp":true,"AttestationObject":"AQ==","ClientDataJson":"e30="}'::jsonb);
        """;

    [Fact]
    public async Task BackfillNullPasskeyTransports_NormalizesNullAndMissingTransports_PreservesPopulated_AndReadsViaUserStore()
    {
        await using var postgres = new SharedPostgresDatabase();
        await postgres.StartAsync();
        await using var db = BuildContext(postgres.GetConnectionString());

        var migrator = db.Database.GetService<IMigrator>();
        await migrator.MigrateAsync(PreviousMigrationId);

        await using (var connection = new NpgsqlConnection(postgres.GetConnectionString()))
        {
            await connection.OpenAsync();
            await using var userCmd = new NpgsqlCommand(InsertUserSql, connection);
            await userCmd.ExecuteNonQueryAsync();
            await using var passkeyCmd = new NpgsqlCommand(InsertPasskeysSql, connection);
            await passkeyCmd.ExecuteNonQueryAsync();
        }

        await migrator.MigrateAsync();

        var user = await db.Users.SingleAsync(u => u.Id == Guid.Parse(UserId));
        using var store = new UserStore<ApplicationUser, ApplicationRole, AppDbContext, Guid>(db);
        var passkeys = await ((IUserPasskeyStore<ApplicationUser>)store).GetPasskeysAsync(user, CancellationToken.None);

        Assert.Equal(3, passkeys.Count);
        var byName = passkeys.ToDictionary(p => p.Name!);
        Assert.NotNull(byName["null-transports"].Transports);
        Assert.Empty(byName["null-transports"].Transports!);
        Assert.NotNull(byName["missing-transports"].Transports);
        Assert.Empty(byName["missing-transports"].Transports!);
        Assert.NotNull(byName["populated-transports"].Transports);
        Assert.Equal(["internal", "hybrid"], byName["populated-transports"].Transports!);

        // Down -> Up re-runs the backfill over already-normalized rows (idempotency check).
        await migrator.MigrateAsync(PreviousMigrationId);
        await migrator.MigrateAsync();

        var rerun = await ((IUserPasskeyStore<ApplicationUser>)store).GetPasskeysAsync(user, CancellationToken.None);
        Assert.Equal(3, rerun.Count);
        var populatedAfterRerun = rerun.Single(p => p.Name == "populated-transports").Transports;
        Assert.NotNull(populatedAfterRerun);
        Assert.Equal(["internal", "hybrid"], populatedAfterRerun!);
    }
}
