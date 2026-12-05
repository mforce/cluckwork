namespace Cluckwork.Application.Modules.Access.Contracts;

public interface IFlockAssignmentsContract
{
    Task<IReadOnlyList<UserFlockAssignment>> ListFlockAssignmentsAsync(Guid userId, CancellationToken ct);

    Task<Result<Guid>> AssignFlockAsync(
        AssignFlockCommand command, Guid accountId, Guid actingUserId, CancellationToken ct);

    Task<Result> UnassignFlockAsync(
        UnassignFlockCommand command, Guid accountId, Guid actingUserId, CancellationToken ct);
}

// #512 T047 — an assignment with its flock's CURRENT name. FlockName is null for
// a farm-wide assignment (FlockId null) and for a flock this caller may not see
// or that no longer resolves; FlockId is kept either way.
public sealed record UserFlockAssignment(Guid Id, Guid? FlockId, string? FlockName);
