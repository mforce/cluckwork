using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Access.Users;
using Cluckwork.Domain.Common;
using Cluckwork.Domain.Modules.Commerce.Contracts;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

public sealed class UserProfileService(
    AppDbContext db,
    IPasswordChangeService passwords) : IUserProfileService
{
    public async Task<UserProfile?> GetUserAsync(
        Guid accountId, Guid userId, CancellationToken ct = default)
    {
        var user = await db.Users
            .Where(u => u.Id == userId && u.AccountId == accountId)
            .Select(u => new { u.Id, u.Email, u.DisplayName, u.Language, u.PreferredStepperUnit })
            .FirstOrDefaultAsync(ct);
        if (user is null) return null;

        var roleNames = await (
            from userRole in db.UserRoles
            join role in db.Roles on userRole.RoleId equals role.Id
            where userRole.UserId == userId
            select role.Name).ToListAsync(ct);
        var effectiveRole = roleNames.OrderByDescending(AccountUserEditor.Rank).FirstOrDefault() ?? "Worker";

        return new UserProfile(
            user.Id, user.Email!, user.DisplayName, effectiveRole, user.Language,
            user.PreferredStepperUnit);
    }

    public async Task<Result> SetLanguageAsync(
        Guid accountId, Guid userId, string? language, CancellationToken ct = default)
    {
        var affected = await db.Users
            .Where(u => u.Id == userId && u.AccountId == accountId)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.Language, language), ct);
        return affected == 0 ? Result.Failure(Error.NotFound("Users", userId)) : Result.Success();
    }

    // #444 — same shape as SetLanguageAsync; the caller has already confirmed a
    // non-null unit is still an active EggUnitConversion.
    public async Task<Result> SetStepperUnitAsync(
        Guid accountId, Guid userId, EggUnit? unit, CancellationToken ct = default)
    {
        var affected = await db.Users
            .Where(u => u.Id == userId && u.AccountId == accountId)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.PreferredStepperUnit, unit), ct);
        return affected == 0 ? Result.Failure(Error.NotFound("Users", userId)) : Result.Success();
    }

    public Task<Result<TokenPair>> ChangeOwnPasswordAsync(
        Guid accountId, Guid userId, string currentPassword, string newPassword, string? code,
        SecondFactorInput.Passkey? passkey, CancellationToken ct = default) =>
        passwords.ChangeOwnPasswordAsync(accountId, userId, currentPassword, newPassword, code, passkey, ct);
}
