using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Domain.Common;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

// #1443 (record 1282 decision 9): starts a StepUp passkey ceremony bound to
// the signed-in caller, shared by step-up and change-password.
internal sealed class StepUpCeremonies(
    AppDbContext db,
    IPasskeyCredentials passkeys,
    IOptions<PasskeyOptions> origins) : IStepUpCeremonies
{
    public async Task<Result<PasskeyCeremonyStart>> StartStepUpPasskeyAsync(
        Guid accountId, Guid userId, string requestHost, CancellationToken ct)
    {
        if (!origins.Value.IsOnFor(requestHost))
            return Result.Failure<PasskeyCeremonyStart>(SecondFactorErrors.PasskeysOff);

        var user = await db.Users.AsNoTracking()
            .SingleOrDefaultAsync(u => u.Id == userId && u.AccountId == accountId, ct);
        if (user is null || !TwoFactorCredentials.SecondFactorsOf(user).Contains(SecondFactorKinds.Passkey))
            return Result.Failure<PasskeyCeremonyStart>(SecondFactorErrors.PasskeyRefused);

        return Result.Success(await passkeys.StartBoundAsync(user, CeremonyPurpose.StepUp, requestHost, ct));
    }
}
