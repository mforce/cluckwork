namespace Cluckwork.Application.Modules.Commerce.Contracts;

// Stage the resolved farm's default unit conversions in the caller's transaction. The caller saves and commits.
public interface IEggUnitConversionProvisioning
{
    void StageDefaults();
}
