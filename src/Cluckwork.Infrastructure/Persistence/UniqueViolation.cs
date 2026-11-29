using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Cluckwork.Infrastructure.Persistence;

// The one place that reads the unique-violation SQLSTATE (CW1005 refuses it anywhere else): a save failed on the
// named unique index or key. A caller names the constraint it expects, so a violation of another index on the same
// table is not handled as its own (#1465).
internal static class UniqueViolation
{
    internal static bool IsOn(Exception exception, string constraint) =>
        exception is DbUpdateException { InnerException: PostgresException { SqlState: PostgresErrorCodes.UniqueViolation } violation }
        && violation.ConstraintName == constraint;
}
