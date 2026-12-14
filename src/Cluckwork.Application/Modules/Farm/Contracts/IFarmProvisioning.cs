namespace Cluckwork.Application.Modules.Farm.Contracts;

// Stage the account for the resolved tenant. The caller saves and commits.
public interface IFarmProvisioning
{
    void StageAccount(string name, string slug, string timeZoneId, string currencyCode, string locale);
}
