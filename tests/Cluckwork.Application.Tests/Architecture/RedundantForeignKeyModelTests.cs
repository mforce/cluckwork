using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;

namespace Cluckwork.Application.Tests.Architecture;

// A foreign key is redundant when another key from the same table to the same principal holds every row it does: each
// of its (dependent column, principal column) pairs is in the other key, and the other key's extra dependent columns
// are never null, since Postgres's default MATCH SIMPLE skips a key with a null column. It adds nothing but a second
// cascade path (#1465's extra AspNetUserPasskeys key, dropped in #1480). An exact duplicate, the same pairs in any
// order, counts too. The walk covers every entity type's keys, inherited ones included. The keys already written this
// way are listed by schema (when set), table and constraint name, which Postgres keeps unique per table, and may
// only be deleted. Tables compare with their schema, and a key on an entity with no table is never redundant.
public sealed class RedundantForeignKeyModelTests
{
    // 47 foreign keys and 50 entity types on 2026-11-29.
    private const int ForeignKeyFloor = 40;

    // "<table>.<constraint>" → why it stays.
    private static readonly Dictionary<string, string> Legacy = new(StringComparer.Ordinal)
    {
        ["AspNetUserRoles.FK_AspNetUserRoles_AspNetUsers_UserId"] =
            "Identity's own UserId key, kept beside #670's tenant-checked (UserId, AccountId) key.",
        ["AspNetUserTokens.FK_AspNetUserTokens_AspNetUsers_UserId"] =
            "Identity's own UserId key, kept beside #1276's tenant-checked (UserId, AccountId) key.",
    };

    [Fact]
    public void NoForeignKey_IsCoveredByAnotherToTheSamePrincipal()
    {
        var model = CompatibilityExceptionScanner.RealModel.Value;
        var walked = model.GetEntityTypes().SelectMany(e => e.GetForeignKeys()).Distinct().Count();
        Assert.True(walked >= ForeignKeyFloor, $"Walked {walked} foreign keys, below the floor of {ForeignKeyFloor}.");

        var found = Redundant(model);
        Assert.True(found.Count == found.Distinct(StringComparer.Ordinal).Count(), "Two redundant keys share a table and name:\n  " + string.Join("\n  ", found));
        var failures = found.Where(k => !Legacy.ContainsKey(k)).Select(k =>
                $"{k}: another foreign key to the same principal holds every row this one does. Drop this narrower or duplicate key.")
            .Concat(Legacy.Keys.Where(k => !found.Contains(k)).Select(k => $"{k}: listed, but no longer redundant. Delete its row."))
            .ToList();

        Assert.True(failures.Count == 0, "Redundant foreign keys:\n  " + string.Join("\n  ", failures));
    }

    [Fact]
    public void Detection_FlagsNarrowerAndDuplicateKeys_AndNotOnesThatHoldOtherRows()
    {
        using var context = new Fixture();

        Assert.Equal([
            "Duplicates.FK_Duplicates_Parties_BuyerId_TenantId",
            "Duplicates.FK_Duplicates_Parties_TenantId_BuyerId",
            "Orders.FK_Orders_Parties_BuyerId",
            "Orders.FK_Orders_Parties_SellerId",
        ], Redundant(context.Model));
    }

    internal static List<string> Redundant(IModel model)
    {
        var keys = model.GetEntityTypes().SelectMany(e => e.GetForeignKeys()).Distinct().ToList();
        return keys.Where(narrow => keys.Any(wide => wide != narrow && Covers(wide, narrow)))
            .Select(k => string.Join(".", new[] { k.DeclaringEntityType.GetSchema(), k.DeclaringEntityType.GetTableName(), k.GetConstraintName() }.OfType<string>()))
            .Order(StringComparer.Ordinal)
            .ToList();
    }

    private static bool Covers(IForeignKey wide, IForeignKey narrow)
    {
        if (narrow.DeclaringEntityType.GetTableName() is null
            || !SameTable(wide.DeclaringEntityType, narrow.DeclaringEntityType)
            || !SameTable(wide.PrincipalEntityType, narrow.PrincipalEntityType))
            return false;
        var narrowPairs = Pairs(narrow).ToHashSet();
        return narrowPairs.IsSubsetOf(Pairs(wide))
            && wide.Properties.Where(p => !narrowPairs.Any(pair => pair.Dependent == p.GetColumnName())).All(p => !p.IsColumnNullable());
    }

    private static bool SameTable(IEntityType a, IEntityType b) =>
        a.GetTableName() == b.GetTableName() && a.GetSchema() == b.GetSchema();

    private static IEnumerable<(string Dependent, string Principal)> Pairs(IForeignKey key) =>
        key.Properties.Zip(key.PrincipalKey.Properties, (d, p) => (d.GetColumnName(), p.GetColumnName()));

    private sealed class Party
    {
        public Guid Id { get; set; }
        public Guid TenantId { get; set; }
    }

    private class Order
    {
        public Guid Id { get; set; }
        public Guid TenantId { get; set; }
        public Guid BuyerId { get; set; }
        public Guid SellerId { get; set; }
    }

    private sealed class LocalOrder : Order;

    private sealed class Line
    {
        public Guid Id { get; set; }
        public Guid TenantId { get; set; }
        public Guid BuyerId { get; set; }
        public Guid? PartnerTenantId { get; set; }
    }

    // Orders: BuyerId under (BuyerId, TenantId) is redundant, and so is SellerId, whose key is declared on the derived
    // LocalOrder beside the base's (SellerId, TenantId). NullableLines: (BuyerId, PartnerTenantId) holds no row whose
    // partner is null. SwappedLines: (BuyerId, TenantId) to (TenantId, Id) maps BuyerId to another column. Duplicates:
    // the same pairs in the other order, so each is flagged.
    private sealed class Fixture() : DbContext(new DbContextOptionsBuilder<Fixture>()
        .UseNpgsql("Host=localhost;Database=unreachable;Username=unreachable;Password=unreachable")
        .EnableServiceProviderCaching(false).Options)
    {
        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<Party>(party =>
            {
                party.ToTable("Parties");
                party.HasAlternateKey(p => new { p.Id, p.TenantId });
                party.HasAlternateKey(p => new { p.TenantId, p.Id });
            });
            modelBuilder.Entity<Order>(order =>
            {
                order.ToTable("Orders");
                order.HasOne<Party>().WithMany().HasForeignKey(o => o.BuyerId);
                order.HasOne<Party>().WithMany().HasForeignKey(o => new { o.BuyerId, o.TenantId })
                    .HasPrincipalKey(p => new { p.Id, p.TenantId });
                order.HasOne<Party>().WithMany().HasForeignKey(o => new { o.SellerId, o.TenantId })
                    .HasPrincipalKey(p => new { p.Id, p.TenantId });
            });
            modelBuilder.Entity<LocalOrder>().HasOne<Party>().WithMany().HasForeignKey(o => o.SellerId);
            modelBuilder.SharedTypeEntity<Line>("NullableLine", line =>
            {
                line.ToTable("NullableLines");
                line.HasOne<Party>().WithMany().HasForeignKey(l => l.BuyerId);
                line.HasOne<Party>().WithMany().HasForeignKey(l => new { l.BuyerId, l.PartnerTenantId })
                    .HasPrincipalKey(p => new { p.Id, p.TenantId });
            });
            modelBuilder.SharedTypeEntity<Line>("SwappedLine", line =>
            {
                line.ToTable("SwappedLines");
                line.HasOne<Party>().WithMany().HasForeignKey(l => l.BuyerId);
                line.HasOne<Party>().WithMany().HasForeignKey(l => new { l.BuyerId, l.TenantId })
                    .HasPrincipalKey(p => new { p.TenantId, p.Id });
            });
            // Same table name as Orders, in another schema: Orders' (BuyerId, TenantId) key holds none of its rows.
            modelBuilder.SharedTypeEntity<Line>("ArchivedLine", line =>
            {
                line.ToTable("Orders", "archive");
                line.HasOne<Party>().WithMany().HasForeignKey(l => l.BuyerId);
            });
            modelBuilder.SharedTypeEntity<Line>("Duplicate", line =>
            {
                line.ToTable("Duplicates");
                line.HasOne<Party>().WithMany().HasForeignKey(l => new { l.BuyerId, l.TenantId })
                    .HasPrincipalKey(p => new { p.Id, p.TenantId });
                line.HasOne<Party>().WithMany().HasForeignKey(l => new { l.TenantId, l.BuyerId })
                    .HasPrincipalKey(p => new { p.TenantId, p.Id });
            });
        }
    }
}
