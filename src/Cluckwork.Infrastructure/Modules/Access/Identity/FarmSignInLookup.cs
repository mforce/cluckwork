using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Farm.Accounts;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

internal sealed class FarmSignInLookup(
    IAccountRepository accounts)
{
    // A control character inside the code names no farm, and Postgres refuses
    // a NUL in a query parameter, so it never reaches the lookup. The lookup
    // trims, so padding such as a trailing tab or newline still signs in.
    public async Task<FarmSignIn?> ResolveFarmCodeAsync(string farmCode, CancellationToken ct = default) =>
        !farmCode.Trim().Any(char.IsControl) && await accounts.FindBySlugAsync(farmCode, ct) is { } account
            ? new FarmSignIn(account.Id, account.IsActive)
            : null;
}
