using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;

namespace Cluckwork.Application.Tests.Architecture;

// A foreign key whose columns are a strict subset of another key's to the same principal adds nothing the wider key
// does not hold, and a second cascade path besides (#1465's extra AspNetUserPasskeys key, dropped in #1481). The walk
// covers every entity type in the real model. The keys already written this way are listed by constraint name, which
// the database keeps unique, and may only be deleted.
public sealed class RedundantForeignKeyModelTests
{
    // 47 foreign keys and 50 entity types on 2026-11-29.
    private const int ForeignKeyFloor = 40;

    // Constraint name → why it stays.
    private static readonly Dictionary<string, string> Legacy = new(StringComparer.Ordinal)
    {
        ["FK_AspNetUserRoles_AspNetUsers_UserId"] =
            "Identity's own UserId key, kept beside #1276's tenant-checked (UserId, AccountId) key.",
        ["FK_AspNetUserTokens_AspNetUsers_UserId"] =
            "Identity's own UserId key, kept beside #1276's tenant-checked (UserId, AccountId) key.",
    };

    [Fact]
    public void NoForeignKey_IsAStrictSubsetOfAnotherToTheSamePrincipal()
    {
        var model = CompatibilityExceptionScanner.RealModel.Value;
        var walked = model.GetEntityTypes().Sum(e => e.GetDeclaredForeignKeys().Count());
        Assert.True(walked >= ForeignKeyFloor, $"Walked {walked} foreign keys, below the floor of {ForeignKeyFloor}.");

        var found = Redundant(model);
        var failures = found.Where(k => !Legacy.ContainsKey(k)).Select(k =>
                $"{k}: its columns are a strict subset of another foreign key to the same principal. Drop the narrower key.")
            .Concat(Legacy.Keys.Where(k => !found.Contains(k)).Select(k => $"{k}: listed, but no longer redundant. Delete its row."))
            .ToList();

        Assert.True(failures.Count == 0, "Redundant foreign keys:\n  " + string.Join("\n  ", failures));
    }

    [Fact]
    public void Detection_FlagsTheNarrowerKey_AndNotDisjointKeys()
    {
        using var context = new Fixture();

        Assert.Equal(["FK_Orders_Parties_BuyerId"], Redundant(context.Model));
    }

    internal static List<string> Redundant(IModel model) =>
        model.GetEntityTypes()
            .SelectMany(e => e.GetDeclaredForeignKeys().GroupBy(k => k.PrincipalEntityType))
            .SelectMany(keys => keys.Where(narrow => keys.Any(wide =>
                narrow.Properties.Select(p => p.Name).ToHashSet().IsProperSubsetOf(wide.Properties.Select(p => p.Name)))))
            .Select(k => k.GetConstraintName() ?? k.ToString()!)
            .Order(StringComparer.Ordinal)
            .ToList();

    private sealed class Party
    {
        public Guid Id { get; set; }
        public Guid TenantId { get; set; }
    }

    private sealed class Order
    {
        public Guid Id { get; set; }
        public Guid TenantId { get; set; }
        public Guid BuyerId { get; set; }
        public Guid SellerId { get; set; }
    }

    // Order has a BuyerId key and a (BuyerId, TenantId) key to Party: the first is redundant. SellerId is a
    // second key to the same principal with disjoint columns, which is not.
    private sealed class Fixture() : DbContext(new DbContextOptionsBuilder<Fixture>()
        .UseNpgsql("Host=localhost;Database=unreachable;Username=unreachable;Password=unreachable")
        .EnableServiceProviderCaching(false).Options)
    {
        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<Party>().HasAlternateKey(p => new { p.Id, p.TenantId });
            modelBuilder.Entity<Order>(order =>
            {
                order.ToTable("Orders");
                order.HasOne<Party>().WithMany().HasForeignKey(o => o.BuyerId);
                order.HasOne<Party>().WithMany().HasForeignKey(o => new { o.BuyerId, o.TenantId })
                    .HasPrincipalKey(p => new { p.Id, p.TenantId });
                order.HasOne<Party>().WithMany().HasForeignKey(o => o.SellerId);
            });
            modelBuilder.Entity<Party>().ToTable("Parties");
        }
    }
}
