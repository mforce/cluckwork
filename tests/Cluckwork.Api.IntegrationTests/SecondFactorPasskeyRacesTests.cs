using System.Net;
using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Domain.Modules.Farm.Contracts;
using Cluckwork.Infrastructure.Modules.Access.Identity;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Cluckwork.Api.IntegrationTests;

// #1284 (G7.3): registration inserts and never updates. A coworker's (or
// another farm's user's) finish with the same credential id lands after the
// attacker's duplicate check passed and before the attacker's write; the
// attacker is refused, nothing of the coworker's row changes, and the
// attacker's ceremony stays spent. The pause is the attacker's second command
// on the passkey table, whatever that command is.
[Collection(SecondFactorCollection.Name)]
public sealed class SecondFactorPasskeyRacesTests(SecondFactorFactory factory) : SecondFactorTestScope(factory)
{
    private async Task AssertADuplicatePasskeyRaceIsRefusedAsync(bool crossFarm)
    {
        var (_, accountId, attackerId, attacker, _) = await SignedInPlainAsync(asOwner: false);
        var victimEmail = $"pk-victim-{Guid.NewGuid():N}@test.local";
        var victimAccount = crossFarm ? await Factory.SeedAccountWithUserAsync(victimEmail, asAdmin: false) : accountId;
        if (!crossFarm) await Factory.SeedUserAsync(accountId, victimEmail, Roles.Manager);
        var victimId = await UserIdAsync(victimAccount, victimEmail);
        var victim = Factory.CreateAuthedClient((await Factory.LoginAsync(victimEmail)).AccessToken);
        var attackerKey = new SoftwareAuthenticator();
        var victimKey = new SoftwareAuthenticator(attackerKey.CredentialId);
        var (attackerGrant, victimGrant) = (await GrantOf(await StepUpAsync(attacker, TestHarness.Password)),
            await GrantOf(await StepUpAsync(victim, TestHarness.Password)));
        var (attackerCeremony, victimCeremony) = (await StartPasskeyAsync(attacker), await StartPasskeyAsync(victim));
        var commands = 0;
        Factory.BeforeCommand.Arm("\"AspNetUserPasskeys\"", async () =>
        {
            if (Interlocked.Increment(ref commands) != 2) return;
            // The victim's first passkey: 200 with a fresh pair.
            Assert.Equal(HttpStatusCode.OK, (await FinishPasskeyAsync(victim, victimGrant, victimCeremony.Id,
                victimKey.Attest(victimCeremony.Options), "Victim's key")).StatusCode);
        }, times: 2);

        var response = await FinishPasskeyAsync(attacker, attackerGrant, attackerCeremony.Id,
            attackerKey.Attest(attackerCeremony.Options), "Attacker's key");

        Assert.True(Factory.BeforeCommand.Fired, "the victim's registration never ran inside the attacker's");
        Assert.Equal((HttpStatusCode.BadRequest, "Auth.PasskeyRefused"), await TitleOf(response));
        var row = await Factory.WithTenantScopeAsync(victimAccount, db => db.UserPasskeys.AsNoTracking()
            .Where(p => p.UserId == victimId).Select(p => new { p.Data.Name, p.Data.PublicKey }).SingleAsync());
        Assert.Equal("Victim's key", row.Name);
        Assert.Equal(victimKey.PublicKey, row.PublicKey);
        Assert.Equal((0, 0), await Factory.PasskeyStateAsync(accountId, attackerId));
        Assert.Equal((1, 1), await Factory.PasskeyStateAsync(victimAccount, victimId));
        Assert.False(await CeremonyExistsAsync(attackerCeremony.Id));
    }

    [Fact]
    public Task ADuplicatePasskeyRacingInTheSameFarm_IsRefused_AndChangesNothing() =>
        AssertADuplicatePasskeyRaceIsRefusedAsync(crossFarm: false);

    [Fact]
    public Task ADuplicatePasskeyRacingInAnotherFarm_IsRefused_AndChangesNothing() =>
        AssertADuplicatePasskeyRaceIsRefusedAsync(crossFarm: true);

    // The refused insert leaves nothing in the scope's change tracker: a later
    // save in the same scope succeeds and writes neither the row nor the
    // user's bumped count, epoch or stamp.
    [Fact]
    public async Task ADuplicatePasskeyRefusal_LeavesTheScopeClean_ForALaterSave()
    {
        var (_, accountId, attackerId, attacker, _) = await SignedInPlainAsync(asOwner: false);
        var victimEmail = $"pk-victim-{Guid.NewGuid():N}@test.local";
        await Factory.SeedUserAsync(accountId, victimEmail, Roles.Manager);
        var victim = Factory.CreateAuthedClient((await Factory.LoginAsync(victimEmail)).AccessToken);
        var attackerKey = new SoftwareAuthenticator();
        var victimKey = new SoftwareAuthenticator(attackerKey.CredentialId);
        var victimGrant = await GrantOf(await StepUpAsync(victim, TestHarness.Password));
        var (attackerCeremony, victimCeremony) = (await StartPasskeyAsync(attacker), await StartPasskeyAsync(victim));
        var stampBefore = await Factory.WithTenantScopeAsync(accountId,
            db => db.Users.Where(u => u.Id == attackerId).Select(u => new { u.SecurityStamp, u.ConcurrencyStamp, u.CredentialEpoch }).SingleAsync());
        var commands = 0;
        Factory.BeforeCommand.Arm("\"AspNetUserPasskeys\"", async () =>
        {
            if (Interlocked.Increment(ref commands) != 2) return;
            Assert.Equal(HttpStatusCode.OK, (await FinishPasskeyAsync(victim, victimGrant, victimCeremony.Id,
                victimKey.Attest(victimCeremony.Options), "Victim's key")).StatusCode);
        }, times: 2);

        using var scope = Factory.Services.CreateScope().ResolveTenantAndActor(accountId, attackerId);
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var passkeys = scope.ServiceProvider.GetRequiredService<IPasskeyCredentials>();
        var (outcome, tracked, laterSave) = await TestHarness.InTransactionAsync(db, async ct =>
        {
            var consumed = await passkeys.ConsumeAsync(attackerCeremony.Id, CeremonyPurpose.Registration, attackerId, ct);
            var outcome = await passkeys.RegisterAsync(consumed!, accountId, attackerId,
                attackerKey.Attest(attackerCeremony.Options), "Attacker's key", "localhost", ct);
            // The identity-map instance a later caller in the scope would get.
            var user = await db.Users.SingleAsync(u => u.Id == attackerId, ct);
            return (outcome, new { user.PasskeyCount, user.SecurityStamp, user.ConcurrencyStamp, user.CredentialEpoch },
                await Record.ExceptionAsync(() => db.SaveChangesAsync(ct)));
        });

        Assert.True(Factory.BeforeCommand.Fired, "the victim's registration never ran inside the attacker's");
        Assert.IsType<RegisterOutcome.Refused>(outcome);
        Assert.Null(laterSave);
        Assert.Equal(new { PasskeyCount = 0, stampBefore.SecurityStamp, stampBefore.ConcurrencyStamp, stampBefore.CredentialEpoch }, tracked);
        Assert.Equal((0, 0), await Factory.PasskeyStateAsync(accountId, attackerId));
        Assert.Equal(stampBefore, await Factory.WithTenantScopeAsync(accountId,
            db => db.Users.Where(u => u.Id == attackerId).Select(u => new { u.SecurityStamp, u.ConcurrencyStamp, u.CredentialEpoch }).SingleAsync()));
    }

    // G7.4: a locked user's finish is refused and spends the ceremony.
    [Fact]
    public async Task ALockedUsersPasskeyFinish_IsRefused_AndSpendsTheCeremony()
    {
        var (_, accountId, userId, client, _) = await SignedInPlainAsync(asOwner: false);
        var grant = await GrantOf(await StepUpAsync(client, TestHarness.Password));
        var ceremony = await StartPasskeyAsync(client);
        await Factory.WithTenantScopeAsync(accountId, async db =>
        {
            var user = await db.Users.SingleAsync(u => u.Id == userId);
            user.LockoutEnd = Factory.Clock.GetUtcNow().AddMinutes(15);
            await db.SaveChangesAsync();
        });

        var response = await FinishPasskeyAsync(client, grant, ceremony.Id, new SoftwareAuthenticator().Attest(ceremony.Options));

        Assert.Equal((HttpStatusCode.BadRequest, "Auth.PasskeyRefused"), await TitleOf(response));
        Assert.Equal((0, 0), await Factory.PasskeyStateAsync(accountId, userId));
        Assert.False(await CeremonyExistsAsync(ceremony.Id));
    }
}
