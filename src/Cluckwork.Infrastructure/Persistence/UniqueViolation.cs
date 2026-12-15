using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Cluckwork.Infrastructure.Persistence;

// The one place that reads the unique-violation SQLSTATE (CW1005 refuses it anywhere else): a SaveChanges failed on
// the named unique index or key. A caller names the constraint it expects, so a violation of another index on the
// same table is not handled as its own (#1465). It covers SaveChanges failures only, which EF wraps in a
// DbUpdateException; ExecuteUpdate, ExecuteDelete and raw SQL throw the PostgresException itself, and a catch on one
// of those needs this helper widened first, together with the signature CW1005 exempts (UniqueViolationAnalyzer) and
// UniqueViolationConstraintTests.Helper.
public static class UniqueViolation
{
    public static bool IsSlugConflict(DbUpdateException exception) => IsOn(exception, "IX_Accounts_Slug");

    internal static bool IsOn(DbUpdateException exception, string constraint) =>
        exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation } violation
        && violation.ConstraintName == constraint;
}
