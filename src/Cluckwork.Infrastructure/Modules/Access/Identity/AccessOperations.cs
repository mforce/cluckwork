using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Access.Users;
using Cluckwork.Domain.Common;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

public sealed class AccessOperations(
    FirstRunAdminService firstRunAdmin,
    AdminRecoveryService recovery,
    IUserAdministrationService identity,
    IPasskeyService passkeys) : IAccessOperations
{
    public Task<Result<FirstRunAdminOutcome>> BootstrapAdminAsync(string? email, CancellationToken ct) =>
        firstRunAdmin.ProvisionAsync(email, ct);

    public Task<Result<AdminRecoveryResult>> RecoverAdminAsync(
        string? email, Guid? accountId, string? reason, CancellationToken ct) =>
        recovery.RecoverAsync(email, accountId, reason, ct);

    public Task<int> ClearPasskeysAsync(Guid accountId, string? reason, CancellationToken ct) =>
        passkeys.ClearPasskeysAsync(accountId, reason, ct);

    public Task<Result<Guid>> CreateUserAsync(
        Guid accountId, string email, string password, string? role, string? name, CancellationToken ct) =>
        identity.CreateUserAsync(accountId, email, password, role, name, mustChangePassword: false, ct: ct);
}
