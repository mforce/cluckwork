using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Cluckwork.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class BackfillNullPasskeyTransports : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Backfill existing passkey rows whose Data.Transports is JSON null or
            // absent to an empty array so Identity 10.0.16's GetPasskeysAsync
            // projection does not throw on EF Core 10 (dotnet/efcore#38454).
            migrationBuilder.Sql(
                """
                UPDATE "AspNetUserPasskeys"
                SET "Data" = jsonb_set("Data", '{Transports}', '[]'::jsonb, true)
                WHERE "Data" -> 'Transports' IS NULL
                   OR jsonb_typeof("Data" -> 'Transports') = 'null';
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Irreversible data backfill: rows that already held [] cannot be distinguished from normalized null/absent rows.
        }
    }
}
