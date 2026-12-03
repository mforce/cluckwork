using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Domain.Common;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

// #1444 (record 1282 G10.1): single owner of ApplicationUser.PasskeySuggestedAt.
// Every read and write requires the resolved tenant of the user's farm.
internal sealed class PasskeySuggestionService(
    AppDbContext db,
    IOptions<PasskeyOptions> origins,
    TimeProvider timeProvider,
    TenantContext tenant) : IPasskeySuggestion
{
    public async Task<bool> ShouldSuggestAsync(
        Guid accountId, Guid userId, string requestHost, bool ownerRequirementApplies, CancellationToken ct = default)
    {
        RequireTenant(accountId);
        if (!origins.Value.IsOnFor(requestHost))
            return false;

        var user = await db.Users.AsNoTracking()
            .SingleOrDefaultAsync(u => u.Id == userId && u.AccountId == accountId, ct);
        if (user is null || user.PasskeySuggestedAt is not null)
            return false;

        var factors = TwoFactorCredentials.SecondFactorsOf(user);
        if (factors.Contains(SecondFactorKinds.Passkey))
            return false;
        if (ownerRequirementApplies && !factors.Contains(SecondFactorKinds.Authenticator))
            return false;

        return true;
    }

    // One guarded UPDATE sets PasskeySuggestedAt once while null and rotates
    // ConcurrencyStamp so a stale full-entity save cannot clear it (#1274 G3.19).
    public async Task<Result> MarkSuggestedAsync(
        Guid accountId, Guid userId, string requestHost, CancellationToken ct = default)
    {
        RequireTenant(accountId);
        if (!origins.Value.IsOnFor(requestHost))
            return Result.Failure(SecondFactorErrors.PasskeysOff);

        await db.Users
            .Where(u => u.Id == userId && u.AccountId == accountId && u.PasskeySuggestedAt == null)
            .ExecuteUpdateAsync(s => s
                .SetProperty(u => u.PasskeySuggestedAt, timeProvider.GetUtcNow())
                .SetProperty(u => u.ConcurrencyStamp, Guid.NewGuid().ToString()), ct);

        return Result.Success();
    }

    private void RequireTenant(Guid accountId)
    {
        if (!tenant.IsResolved || tenant.AccountId != accountId)
            throw new InvalidOperationException("Passkey suggestion operations run under the resolved tenant of the user's farm.");
    }
}
