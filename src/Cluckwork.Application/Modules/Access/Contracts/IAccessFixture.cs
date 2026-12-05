namespace Cluckwork.Application.Modules.Access.Contracts;

// Simulation fixture write; registered beside the seeders outside Production.
// The trusted seeder holds no step-up grant, so this skips FlockAssignmentsContract's
// step-up check and AssignFlockHandler's Worker-role check.
public interface IAccessFixture
{
    // Assigns the flock to the farm's user unless already assigned, writes the
    // acting user's User.FlockAssign audit row with the flock's name, and saves
    // once. Throws when the user or the flock is not in accountId's farm.
    Task EnsureFlockAssignmentAsync(
        Guid accountId, Guid userId, string email, Guid flockId, CancellationToken ct = default);
}
