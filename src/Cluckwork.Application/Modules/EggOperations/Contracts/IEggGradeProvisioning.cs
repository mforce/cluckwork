namespace Cluckwork.Application.Modules.EggOperations.Contracts;

// Stage the resolved farm's default grades in the caller's transaction. The caller saves and commits.
public interface IEggGradeProvisioning
{
    void StageDefaults();
}
