using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Infrastructure.Modules.Access.Identity;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;

namespace Cluckwork.Api.IntegrationTests;

// BackfillNullPasskeyTransports must normalize JSON null and absent Transports
// without rewriting already-settled rows (dotnet/efcore#38454).
public sealed class PasskeyTransportsBackfillMigrationTests
{
    private const string PreviousMigrationId = "20261128061928_DropRedundantPasskeyUserForeignKey";
    private const string TargetMigrationId = "20261211015413_BackfillNullPasskeyTransports";
    private const string DefaultAccountId = "0000000a-0000-0000-0000-000000000001";
    private const string UserId = "0000000a-0000-0000-0000-000000001570";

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
            false, false, false, true, 0, 4);
        """;

    private const string InsertPasskeysSql = $$"""
        INSERT INTO "AspNetUserPasskeys" ("CredentialId", "UserId", "AccountId", "Data")
        VALUES
            ('\x0101'::bytea, '{{UserId}}'::uuid, '{{DefaultAccountId}}'::uuid,
             '{"Name":"null-transports","CreatedAt":"2026-12-10T00:00:00+00:00","PublicKey":"AQ==","SignCount":0,"Transports":null,"IsUserVerified":true,"IsBackupEligible":true,"IsBackedUp":true,"AttestationObject":"AQ==","ClientDataJson":"e30="}'::jsonb),
            ('\x0202'::bytea, '{{UserId}}'::uuid, '{{DefaultAccountId}}'::uuid,
             '{"Name":"missing-transports","CreatedAt":"2026-12-10T00:00:00+00:00","PublicKey":"AQ==","SignCount":0,"IsUserVerified":true,"IsBackupEligible":true,"IsBackedUp":true,"AttestationObject":"AQ==","ClientDataJson":"e30="}'::jsonb),
            ('\x0303'::bytea, '{{UserId}}'::uuid, '{{DefaultAccountId}}'::uuid,
             '{"Name":"populated-transports","CreatedAt":"2026-12-10T00:00:00+00:00","PublicKey":"AQ==","SignCount":0,"Transports":["internal","hybrid"],"IsUserVerified":true,"IsBackupEligible":true,"IsBackedUp":true,"AttestationObject":"AQ==","ClientDataJson":"e30="}'::jsonb),
            ('\x0404'::bytea, '{{UserId}}'::uuid, '{{DefaultAccountId}}'::uuid,
             '{"Name":"empty-transports","CreatedAt":"2026-12-10T00:00:00+00:00","PublicKey":"AQ==","SignCount":0,"Transports":[],"IsUserVerified":true,"IsBackupEligible":true,"IsBackedUp":true,"AttestationObject":"AQ==","ClientDataJson":"e30="}'::jsonb);
        """;

    private static async Task<Dictionary<string, string>> ReadXminsAsync(string connectionString)
    {
        var xmins = new Dictionary<string, string>(StringComparer.Ordinal);
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        await using var cmd = new NpgsqlCommand(
            $"""SELECT "Data" ->> 'Name', xmin::text FROM "AspNetUserPasskeys" WHERE "UserId" = '{UserId}'::uuid""",
            connection);
        await using var reader = await cmd.ExecuteReaderAsync();
        while (await reader.ReadAsync())
            xmins[reader.GetString(0)] = reader.GetString(1);
        return xmins;
    }

    private static void AssertNormalizedPasskeys(IList<UserPasskeyInfo> passkeys)
    {
        Assert.Equal(4, passkeys.Count);
        var byName = passkeys.ToDictionary(p => p.Name!);
        Assert.NotNull(byName["null-transports"].Transports);
        Assert.Empty(byName["null-transports"].Transports!);
        Assert.NotNull(byName["missing-transports"].Transports);
        Assert.Empty(byName["missing-transports"].Transports!);
        Assert.NotNull(byName["empty-transports"].Transports);
        Assert.Empty(byName["empty-transports"].Transports!);
        Assert.NotNull(byName["populated-transports"].Transports);
        Assert.Equal(["internal", "hybrid"], byName["populated-transports"].Transports!);
    }

    [Fact]
    public async Task BackfillNullPasskeyTransports_NormalizesNullAndMissingTransports_PreservesSettledRows_AndReadsViaUserStore()
    {
        await using var postgres = new SharedPostgresDatabase();
        await postgres.StartAsync();
        var connectionString = postgres.GetConnectionString();
        await using var db = BusinessRecordChronologyMigrationTests.BuildContext(connectionString);

        var migrator = db.Database.GetService<IMigrator>();
        await migrator.MigrateAsync(PreviousMigrationId);

        await using (var connection = new NpgsqlConnection(connectionString))
        {
            await connection.OpenAsync();
            await using var userCmd = new NpgsqlCommand(InsertUserSql, connection);
            await userCmd.ExecuteNonQueryAsync();
            await using var passkeyCmd = new NpgsqlCommand(InsertPasskeysSql, connection);
            await passkeyCmd.ExecuteNonQueryAsync();
        }

        var before = await ReadXminsAsync(connectionString);

        await migrator.MigrateAsync(TargetMigrationId);

        var afterFirst = await ReadXminsAsync(connectionString);
        Assert.NotEqual(before["null-transports"], afterFirst["null-transports"]);
        Assert.NotEqual(before["missing-transports"], afterFirst["missing-transports"]);
        Assert.Equal(before["empty-transports"], afterFirst["empty-transports"]);
        Assert.Equal(before["populated-transports"], afterFirst["populated-transports"]);

        var user = await db.Users.SingleAsync(u => u.Id == Guid.Parse(UserId));
        using var store = new UserStore<ApplicationUser, ApplicationRole, AppDbContext, Guid>(db);
        AssertNormalizedPasskeys(await ((IUserPasskeyStore<ApplicationUser>)store).GetPasskeysAsync(user, CancellationToken.None));

        await migrator.MigrateAsync(PreviousMigrationId);
        await migrator.MigrateAsync(TargetMigrationId);

        var afterReplay = await ReadXminsAsync(connectionString);
        Assert.Equal(afterFirst, afterReplay);
        AssertNormalizedPasskeys(await ((IUserPasskeyStore<ApplicationUser>)store).GetPasskeysAsync(user, CancellationToken.None));
    }
}
