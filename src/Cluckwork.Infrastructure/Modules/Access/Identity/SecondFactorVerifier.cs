using System.Diagnostics;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

internal sealed class SecondFactorVerifier(
    AppDbContext db, UserManager<ApplicationUser> userManager, ITwoFactorCredentials codes, IPasskeyCredentials passkeys)
{
    internal async Task<FactorOutcome> VerifyAsync(
        Guid accountId, Guid userId, FactorProof proof, ProofBinding binding, CancellationToken ct)
    {
        var held = await UserRowLock.LoadLockedAsync(db, accountId, userId, ct);
        if (held is null) return new FactorOutcome.Superseded();
        var user = held.HeldUser(db);
        var kind = proof is FactorProof.Passkey ? FactorKind.Passkey : FactorKind.Authenticator;
        if (!TwoFactorCredentials.Admits(user, binding, kind)) return new FactorOutcome.Superseded();
        if (await userManager.IsLockedOutAsync(user)) return new FactorOutcome.Rejected(Charged: false);

        if (proof is FactorProof.Code code)
            return await codes.VerifyCodeAsync(held, code.Value, binding, ct);
        if (proof is not FactorProof.Passkey passkey) throw new UnreachableException();
        if (passkey.Ceremony is not { } ceremony) return new FactorOutcome.Rejected(Charged: false);
        var outcome = await passkeys.AssertAsync(
            ceremony, user.Id, passkey.ExpectedCredentialId, passkey.CredentialJson, passkey.RequestHost, ct);
        if (outcome is not AssertionOutcome.Accepted accepted) return new FactorOutcome.Rejected(Charged: false);
        await codes.RecordAcceptanceAsync(held, binding);
        return new FactorOutcome.Accepted(null, accepted.Passkey);
    }
}
