namespace Cluckwork.Infrastructure.Persistence;

// The database's clock inside an EF query: AppDbContext maps UtcNow() to Postgres now(), so the database decides and
// replicas cannot disagree. CW1006 refuses the BCL clock property that Npgsql translated the same way. Outside a
// query it throws.
internal static class PostgresClock
{
    internal static DateTimeOffset UtcNow() =>
        throw new InvalidOperationException("PostgresClock.UtcNow() runs only inside an EF query, as now().");
}
