using Microsoft.AspNetCore.Identity;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

internal static class IdentityErrors
{
    internal static bool IsConcurrencyFailure(IdentityResult result) =>
        result.Errors.Any(e => e.Code == "ConcurrencyFailure");

    internal static string Describe(IdentityResult result) =>
        string.Join(" ", result.Errors.Select(e => e.Description));
}
