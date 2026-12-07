# AGENTS.md: `src/Cluckwork.Infrastructure/Persistence/`

Rules for EF Core persistence, migrations and the generated schema docs. The root [`AGENTS.md`](../../../AGENTS.md) and [`src/AGENTS.md`](../../AGENTS.md) apply too. [`CONTRIBUTING.md`](../../../CONTRIBUTING.md#changing-the-database-schema) has the migration commands.

## Migrations and schema

- Add one migration per change. Leave `InitialCreate` frozen (`MigrationSecurityReviewTests`). → [`407-migration-freeze.md`](../../../docs/decisions/407-migration-freeze.md)
- Provision reference data with guarded `migrationBuilder.Sql`. Guard grades as a set and roles, conversions and the default account per key. Keep reference data out of `HasData` and `InsertData` to preserve farm edits. → [Base provisioning](../../../docs/decisions/283-migrations-base-provisioning.md)
- Regenerate `docs/schema/` with `tools/schema-docs/generate.sh` after every migration and after a rebase conflict. Never hand-edit it. → [`417-schema-docs.md`](../../../docs/decisions/417-schema-docs.md)
- Do not time-partition `AuditEvents`. If it ever needs partitions, partition by `AccountId`. → [`505-audit-events-no-time-partition.md`](../../../docs/decisions/505-audit-events-no-time-partition.md)

## Enforced rules and their records

- Drop narrower or duplicate foreign keys flagged by `RedundantForeignKeyModelTests`. Its diagnostic names the key.
- Set `CLUCKWORK_MIGRATIONS_CONNECTION`. For plaintext loopback only, opt in with `CLUCKWORK_MIGRATIONS_ALLOW_INSECURE_LOOPBACK=true`. `AppDbContextDesignTimeFactoryTests` checks connection and TLS rules. → [Design-time migration connections](../../../docs/decisions/318-design-time-migration-connection.md)
