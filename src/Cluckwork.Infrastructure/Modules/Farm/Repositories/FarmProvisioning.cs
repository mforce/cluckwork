using Cluckwork.Application.Modules.Farm.Contracts;
using Cluckwork.Domain.Modules.Farm.Accounts;
using Cluckwork.Infrastructure.Persistence;

namespace Cluckwork.Infrastructure.Modules.Farm.Repositories;

public sealed class FarmProvisioning(AppDbContext db, TenantContext tenant) : IFarmProvisioning
{
    public void StageAccount(string name, string slug, string timeZoneId, string currencyCode, string locale)
    {
        if (!tenant.IsResolved)
            throw new InvalidOperationException("Staging a farm requires a resolved tenant.");
        if (db.Database.CurrentTransaction is null)
            throw new InvalidOperationException("Staging a farm requires the provisioning transaction.");

        db.Accounts.Add(Account.Create(tenant.AccountId, name, slug, timeZoneId, currencyCode, locale));
    }
}
