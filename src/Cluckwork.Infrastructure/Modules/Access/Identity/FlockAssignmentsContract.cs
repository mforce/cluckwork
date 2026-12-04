using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Access.Users;
using Cluckwork.Application.Modules.Access.Users.AssignFlock;
using Cluckwork.Application.Modules.FlockManagement.Contracts;
using Cluckwork.Domain.Common;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

public sealed class FlockAssignmentsContract(
    AssignFlockHandler assignFlock,
    UnassignFlockHandler unassignFlock,
    IStepUpGrantService stepUp,
    IUserRoleAssignmentRepository assignments,
    IFlockLookup flocks) : IFlockAssignmentsContract
{
    // #859 — names come from Flock Management's lookup, whose filtered read
    // decides which flocks this caller may see (#613): one bounded read for the
    // whole list, after the assignment read.
    public async Task<IReadOnlyList<UserFlockAssignment>> ListFlockAssignmentsAsync(Guid userId, CancellationToken ct)
    {
        var rows = await assignments.ListByUserAsync(userId, ct);
        var names = await flocks.GetDisplayNamesAsync(rows.Select(a => a.FlockId).OfType<Guid>().ToList(), ct);
        return rows.Select(a => new UserFlockAssignment(a.Id, a.FlockId,
            a.FlockId is { } id && names.TryGetValue(id, out var flock) ? flock.Name : null)).ToList();
    }

    public Task<Result<Guid>> AssignFlockAsync(
        AssignFlockCommand command, Guid accountId, Guid actingUserId, CancellationToken ct) =>
        stepUp.WithGrantAsync(accountId, actingUserId, command.StepUpToken,
            () => assignFlock.HandleAsync(command, accountId, ct), ct);

    public Task<Result> UnassignFlockAsync(
        UnassignFlockCommand command, Guid accountId, Guid actingUserId, CancellationToken ct) =>
        stepUp.WithGrantAsync(accountId, actingUserId, command.StepUpToken,
            () => unassignFlock.HandleAsync(command, accountId, ct), ct);
}
