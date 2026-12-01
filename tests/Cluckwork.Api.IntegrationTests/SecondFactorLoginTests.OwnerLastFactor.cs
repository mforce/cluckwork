using System.Net;
using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Application.Common;
using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Access.Users;
using Cluckwork.Domain.Common;
using Cluckwork.Domain.Modules.Farm.Contracts;
using Microsoft.Extensions.DependencyInjection;

namespace Cluckwork.Api.IntegrationTests;

// #1443 (record 1282 decision 16 and 18): an Owner keeps at least one second
// factor (the app or a passkey) while TwoFactor:RequireForOwners is on (G9.5).
public sealed partial class SecondFactorLoginTests
{
    private async Task<(Guid AccountId, Guid UserId, SoftwareAuthenticator Key, HttpClient Client, string Jwt)> OwnerWithPasskeysAsync(int count)
    {
        var email = $"pk-owner-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(email);
        var userId = await UserIdAsync(accountId, email);
        var key = new SoftwareAuthenticator();
        await factory.SeedPasskeyAsync(accountId, userId, key);
        for (var i = 1; i < count; i++)
            await factory.SeedPasskeyAsync(accountId, userId, new SoftwareAuthenticator());
        var jwt = (await TestHarness.ReadTokensAsync(await SignInWithPasskeyAsync(key))).AccessToken;
        return (accountId, userId, key, factory.CreateAuthedClient(jwt), jwt);
    }

    // G9.5: an Owner with one passkey and no app cannot remove it; the 409
    // comes before the grant is spent and changes nothing.
    [Fact]
    public async Task AnOwnerWithOnePasskeyAndNoApp_CannotRemoveTheirLastPasskey_AndGrantStaysUnspent()
    {
        var (accountId, userId, key, client, _) = await OwnerWithPasskeysAsync(1);
        var grant = (await GrantOf(await StepUpWithKeyAsync(client, key)))!;

        var response = await RemovePasskeyAsync(client, key.Id, grant);

        Assert.Equal((HttpStatusCode.Conflict, PasskeyErrorCodes.LastFactor), await TitleOf(response));
        Assert.Equal((1, 1), await factory.PasskeyStateAsync(accountId, userId));
        Assert.Empty(await AuditRowsAsync(accountId, userId, AuditActions.UserPasskeyRemoved));
        Assert.True((await ValidateGrantAsync(accountId, userId, grant)).IsSuccess, "the refusal spent the grant");
    }

    // G9.5: an Owner with two passkeys and no app can remove the first, and is
    // refused on the last with the grant unspent.
    [Fact]
    public async Task AnOwnerWithTwoPasskeysAndNoApp_CanRemoveOne_AndCannotRemoveTheLast()
    {
        var (accountId, userId, key, client, _) = await OwnerWithPasskeysAsync(2);
        var secondId = (await PasskeysOfAsync(accountId, userId)).Select(p => p.Id).Single(id => id != key.Id);
        var firstGrant = (await GrantOf(await StepUpWithKeyAsync(client, key)))!;

        var removed = await RemovePasskeyAsync(client, secondId, firstGrant);

        Assert.Equal(HttpStatusCode.OK, removed.StatusCode);
        var fresh = factory.CreateAuthedClient((await TestHarness.ReadTokensAsync(removed)).AccessToken);
        Assert.Equal((1, 1), await factory.PasskeyStateAsync(accountId, userId));

        var lastGrant = (await GrantOf(await StepUpWithKeyAsync(fresh, key)))!;
        var refused = await RemovePasskeyAsync(fresh, key.Id, lastGrant);

        Assert.Equal((HttpStatusCode.Conflict, PasskeyErrorCodes.LastFactor), await TitleOf(refused));
        Assert.Equal((1, 1), await factory.PasskeyStateAsync(accountId, userId));
        Assert.Single(await AuditRowsAsync(accountId, userId, AuditActions.UserPasskeyRemoved));
        Assert.True((await ValidateGrantAsync(accountId, userId, lastGrant)).IsSuccess, "the refusal spent the grant");
    }

    // G9.5: an Owner with both the app and one passkey can remove either
    // factor, keeping the other, and is then refused on the remaining one.
    [Theory]
    [InlineData("turn-off")]
    [InlineData("remove-passkey")]
    public async Task AnOwnerWithAppAndOnePasskey_CanRemoveEitherFactor_KeepingTheOther(string firstAction)
    {
        var (email, factor) = await SeedEnrolledAsync();
        var key = new SoftwareAuthenticator();
        await factory.SeedPasskeyAsync(factor.AccountId, factor.UserId, key);
        var client = factory.CreateAuthedClient((await factory.LoginAsync(email)).AccessToken);
        var grant = (await GrantOf(await StepUpWithKeyAsync(client, key)))!;

        if (firstAction == "turn-off")
        {
            var turnedOff = await DeleteWithGrantAsync(client, TwoFactorPath, grant);
            Assert.Equal(HttpStatusCode.OK, turnedOff.StatusCode);
            var fresh = factory.CreateAuthedClient((await TestHarness.ReadTokensAsync(turnedOff)).AccessToken);
            Assert.False((await FactorStateAsync(factor.AccountId, factor.UserId)).Enabled);
            Assert.Equal((1, 1), await factory.PasskeyStateAsync(factor.AccountId, factor.UserId));
            Assert.Single(await AuditRowsAsync(factor.AccountId, factor.UserId, AuditActions.UserTwoFactorDisabled));

            var remainingGrant = (await GrantOf(await StepUpWithKeyAsync(fresh, key)))!;
            var refused = await RemovePasskeyAsync(fresh, key.Id, remainingGrant);
            Assert.Equal((HttpStatusCode.Conflict, PasskeyErrorCodes.LastFactor), await TitleOf(refused));
            Assert.Equal((1, 1), await factory.PasskeyStateAsync(factor.AccountId, factor.UserId));
            Assert.True((await ValidateGrantAsync(factor.AccountId, factor.UserId, remainingGrant)).IsSuccess, "the refusal spent the grant");
        }
        else
        {
            var removed = await RemovePasskeyAsync(client, key.Id, grant);
            Assert.Equal(HttpStatusCode.OK, removed.StatusCode);
            var fresh = factory.CreateAuthedClient((await TestHarness.ReadTokensAsync(removed)).AccessToken);
            Assert.True((await FactorStateAsync(factor.AccountId, factor.UserId)).Enabled);
            Assert.Equal((0, 0), await factory.PasskeyStateAsync(factor.AccountId, factor.UserId));
            Assert.Single(await AuditRowsAsync(factor.AccountId, factor.UserId, AuditActions.UserPasskeyRemoved));

            var remainingGrant = (await GrantOf(await StepUpAsync(fresh, TestHarness.Password, factor.RecoveryCodes[0])))!;
            var refused = await DeleteWithGrantAsync(fresh, TwoFactorPath, remainingGrant);
            Assert.Equal((HttpStatusCode.Forbidden, EnrolmentErrorCodes.OwnerCannotTurnOff), await TitleOf(refused));
            Assert.True((await FactorStateAsync(factor.AccountId, factor.UserId)).Enabled);
            Assert.True((await ValidateGrantAsync(factor.AccountId, factor.UserId, remainingGrant)).IsSuccess, "the refusal spent the grant");
        }
    }

    // With TwoFactor:RequireForOwners off, an Owner removes their last passkey
    // like a Manager.
    [Fact]
    public async Task WithTheRequirementOff_AnOwnerWithOnePasskeyAndNoApp_CanRemoveIt()
    {
        var (accountId, userId, key, _, jwt) = await OwnerWithPasskeysAsync(1);
        using var host = factory.WithWebHostBuilder(builder => builder.UseSetting("TwoFactor:RequireForOwners", "false"));
        var client = host.CreateClient(TestHarness.Cookieless(factory));
        client.DefaultRequestHeaders.Authorization = new("Bearer", jwt);
        var grant = (await GrantOf(await StepUpWithKeyAsync(client, key)))!;

        var response = await RemovePasskeyAsync(client, key.Id, grant);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal((0, 0), await factory.PasskeyStateAsync(accountId, userId));
        Assert.Single(await AuditRowsAsync(accountId, userId, AuditActions.UserPasskeyRemoved));
    }

    // A non-Owner is never subject to the Owner requirement and can remove
    // their only passkey.
    [Fact]
    public async Task AManagerWithOnePasskeyAndNoApp_CanRemoveIt()
    {
        var (user, client, _) = await SignedInPasskeyUserAsync();
        var grant = (await GrantOf(await StepUpWithKeyAsync(client, user.Key)))!;

        var response = await RemovePasskeyAsync(client, user.Key.Id, grant);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal((0, 0), await factory.PasskeyStateAsync(user.AccountId, user.UserId));
        Assert.Single(await AuditRowsAsync(user.AccountId, user.UserId, AuditActions.UserPasskeyRemoved));
    }

    // Passkey removal spends its grant before the user-row lock; a change that
    // lands in between leaves the asking session stale (401 Auth.CredentialsSuperseded).
    [Theory]
    [InlineData("Owner password reset")]
    [InlineData("disable")]
    public async Task RemovingYourOwnPasskey_AfterTheSessionWentStaleUnderTheRequest_IsRefused(string change)
    {
        var (accountId, ownerId, _) = await FarmWithOwnerAsync();
        var email = $"pk-stale-{Guid.NewGuid():N}@test.local";
        await factory.SeedUserAsync(accountId, email, Roles.Manager);
        var userId = await UserIdAsync(accountId, email);
        var key = new SoftwareAuthenticator();
        await factory.SeedPasskeyAsync(accountId, userId, key);
        var client = factory.CreateAuthedClient((await TestHarness.ReadTokensAsync(await SignInWithPasskeyAsync(key))).AccessToken);
        var grant = (await GrantOf(await StepUpWithKeyAsync(client, key)))!;
        factory.BeforeCommand.Arm("FOR NO KEY UPDATE", async () =>
        {
            using var scope = factory.Services.CreateScope().ResolveTenantAndActor(accountId, ownerId);
            var identity = scope.ServiceProvider.GetRequiredService<IIdentityProvider>();
            var done = change == "disable"
                ? await identity.DisableUserAsync(accountId, userId, ownerId, "test")
                : await identity.SetUserPasswordAsync(accountId, userId, NewPassword);
            Assert.True(done.IsSuccess, change);
        });

        var response = await RemovePasskeyAsync(client, key.Id, grant);

        Assert.True(factory.BeforeCommand.Fired, "the concurrent change never ran");
        Assert.Equal((HttpStatusCode.Unauthorized, CredentialErrorCodes.Superseded), await TitleOf(response));
        Assert.Equal((1, 1), await factory.PasskeyStateAsync(accountId, userId));
        Assert.Empty(await AuditRowsAsync(accountId, userId, AuditActions.UserPasskeyRemoved));
    }

    // G9.5: an Owner with the app and one passkey fires turn-off and passkey
    // removal from one session. Both pass their pre-grant untracked reads and
    // spend their grants before either commits; the first commits and the
    // second is refused under the user-row lock, leaving the Owner with one
    // factor in both orders.
    [Theory]
    [InlineData("turn-off-first")]
    [InlineData("remove-passkey-first")]
    public async Task ConcurrentTurnOffAndPasskeyRemoval_LeaveAnOwnerWithOneFactor(string order)
    {
        var (email, factor) = await SeedEnrolledAsync();
        var key = new SoftwareAuthenticator();
        await factory.SeedPasskeyAsync(factor.AccountId, factor.UserId, key);
        var client = factory.CreateAuthedClient((await factory.LoginAsync(email)).AccessToken);
        var turnOffGrant = (await GrantOf(await StepUpWithKeyAsync(client, key)))!;
        var removeGrant = (await GrantOf(await StepUpWithKeyAsync(client, key)))!;

        var paused = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var release = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        factory.BeforeCommand.Arm("FOR NO KEY UPDATE", async () =>
        {
            paused.SetResult();
            await release.Task.WaitAsync(TimeSpan.FromSeconds(10));
        });

        HttpResponseMessage winner;
        HttpResponseMessage loser;
        if (order == "turn-off-first")
        {
            var loserTask = RemovePasskeyAsync(client, key.Id, removeGrant);
            await paused.Task.WaitAsync(TimeSpan.FromSeconds(10));
            winner = await DeleteWithGrantAsync(client, TwoFactorPath, turnOffGrant);
            release.SetResult();
            loser = await loserTask;
        }
        else
        {
            var loserTask = DeleteWithGrantAsync(client, TwoFactorPath, turnOffGrant);
            await paused.Task.WaitAsync(TimeSpan.FromSeconds(10));
            winner = await RemovePasskeyAsync(client, key.Id, removeGrant);
            release.SetResult();
            loser = await loserTask;
        }

        Assert.True(factory.BeforeCommand.Fired, "the paused request never reached the user-row lock");
        Assert.Equal(HttpStatusCode.OK, winner.StatusCode);
        Assert.Equal((HttpStatusCode.Unauthorized, CredentialErrorCodes.Superseded), await TitleOf(loser));

        var enabled = (await FactorStateAsync(factor.AccountId, factor.UserId)).Enabled;
        var (passkeyCount, passkeyRows) = await factory.PasskeyStateAsync(factor.AccountId, factor.UserId);
        Assert.Equal(passkeyCount, passkeyRows);
        if (order == "turn-off-first")
        {
            Assert.False(enabled);
            Assert.Equal(1, passkeyCount);
        }
        else
        {
            Assert.True(enabled);
            Assert.Equal(0, passkeyCount);
        }
    }

    // The locked checks in IdentityProvider and PasskeyService enforce the
    // last-factor rule under the user-row lock independently of AccessModule's
    // early read, mapping directly to Auth.OwnerCannotTurnOffTwoFactor and Auth.LastFactor.
    [Fact]
    public async Task TheLockedChecks_RefuseLeavingNoFactor_WhenKeepLastFactorIsTrue()
    {
        var (_, appFactor) = await SeedEnrolledAsync();
        var appEpoch = (await FactorStateAsync(appFactor.AccountId, appFactor.UserId)).Epoch;
        var (pkAccount, pkUser, key, _, _) = await OwnerWithPasskeysAsync(1);
        var pkEpoch = (await FactorStateAsync(pkAccount, pkUser)).Epoch;

        Result<TokenPair?> turnOff;
        using (var scope = factory.Services.CreateScope().ResolveTenantAndActor(appFactor.AccountId, appFactor.UserId))
            turnOff = await scope.ServiceProvider.GetRequiredService<IIdentityProvider>()
                .TurnOffTwoFactorAsync(appFactor.AccountId, appFactor.UserId, appEpoch, keepLastFactor: true);

        Result<TokenPair> remove;
        using (var scope = factory.Services.CreateScope().ResolveTenantAndActor(pkAccount, pkUser))
            remove = await scope.ServiceProvider.GetRequiredService<IPasskeyService>()
                .RemovePasskeyAsync(pkAccount, pkUser, pkEpoch, key.CredentialId, keepLastFactor: true);

        Assert.True(turnOff.IsFailure);
        Assert.Equal(EnrolmentErrorCodes.OwnerCannotTurnOff, turnOff.Error.Code);
        Assert.True((await FactorStateAsync(appFactor.AccountId, appFactor.UserId)).Enabled);
        Assert.True(remove.IsFailure);
        Assert.Equal(PasskeyErrorCodes.LastFactor, remove.Error.Code);
        Assert.Equal((1, 1), await factory.PasskeyStateAsync(pkAccount, pkUser));
    }

    // #1443 (maintainer, 2026-12-01): the pre-grant read checks only the user's
    // row, so an Owner with one passkey and no app gets 409 Auth.LastFactor
    // (grant unspent) for any valid credential ID, theirs or not.
    [Fact]
    public async Task AnOwnerWithOnePasskeyAndNoApp_SendingAnotherCredentialId_Gets409LastFactor_AndGrantStaysUnspent()
    {
        var (accountId, userId, key, client, _) = await OwnerWithPasskeysAsync(1);
        var other = await PasskeyUserAsync();
        var grant = (await GrantOf(await StepUpWithKeyAsync(client, key)))!;

        var response = await RemovePasskeyAsync(client, other.Key.Id, grant);

        Assert.Equal((HttpStatusCode.Conflict, PasskeyErrorCodes.LastFactor), await TitleOf(response));
        Assert.True((await ValidateGrantAsync(accountId, userId, grant)).IsSuccess, "the refusal spent the grant");
        Assert.Equal((1, 1), await factory.PasskeyStateAsync(accountId, userId));
        Assert.Equal((1, 1), await factory.PasskeyStateAsync(other.AccountId, other.UserId));
        Assert.Empty(await AuditRowsAsync(accountId, userId, AuditActions.UserPasskeyRemoved));
        Assert.Empty(await AuditRowsAsync(other.AccountId, other.UserId, AuditActions.UserPasskeyRemoved));
    }

    // Neighbours of the last-passkey rule: an Owner with the app too, an Owner
    // with zero or two passkeys and no app, a non-Owner, or an Owner while
    // TwoFactor:RequireForOwners is off still gets 404 Passkeys.NotFound for a
    // credential ID that is not theirs.
    [Theory]
    [InlineData("owner-with-app-and-passkey")]
    [InlineData("owner-with-zero-passkeys-and-no-app")]
    [InlineData("owner-with-two-passkeys-and-no-app")]
    [InlineData("non-owner-with-passkey")]
    [InlineData("owner-requirement-off")]
    public async Task SendingAnotherCredentialId_Gets404NotFound_ForNeighboursOfAnOwnersLastPasskey(string callerKind)
    {
        var other = await PasskeyUserAsync();
        Guid callerAccountId;
        Guid callerUserId;
        var expectedCallerPasskeys = 1;
        HttpResponseMessage response;

        switch (callerKind)
        {
            case "owner-with-app-and-passkey":
            {
                var (email, factor) = await SeedEnrolledAsync();
                var key = new SoftwareAuthenticator();
                await factory.SeedPasskeyAsync(factor.AccountId, factor.UserId, key);
                var client = factory.CreateAuthedClient((await factory.LoginAsync(email)).AccessToken);
                var grant = (await GrantOf(await StepUpWithKeyAsync(client, key)))!;
                callerAccountId = factor.AccountId;
                callerUserId = factor.UserId;
                response = await RemovePasskeyAsync(client, other.Key.Id, grant);
                break;
            }
            case "owner-with-zero-passkeys-and-no-app":
            {
                var email = $"pk-owner-zero-{Guid.NewGuid():N}@test.local";
                callerAccountId = await factory.SeedAccountWithUserAsync(email);
                callerUserId = await UserIdAsync(callerAccountId, email);
                var client = factory.CreateAuthedClient((await factory.LoginAsync(email)).AccessToken);
                var grant = (await GrantOf(await StepUpAsync(client, TestHarness.Password)))!;
                expectedCallerPasskeys = 0;
                response = await RemovePasskeyAsync(client, other.Key.Id, grant);
                break;
            }
            case "owner-with-two-passkeys-and-no-app":
            {
                var (accountId, userId, key, client, _) = await OwnerWithPasskeysAsync(2);
                var grant = (await GrantOf(await StepUpWithKeyAsync(client, key)))!;
                callerAccountId = accountId;
                callerUserId = userId;
                expectedCallerPasskeys = 2;
                response = await RemovePasskeyAsync(client, other.Key.Id, grant);
                break;
            }
            case "non-owner-with-passkey":
            {
                var (user, client, _) = await SignedInPasskeyUserAsync();
                var grant = (await GrantOf(await StepUpWithKeyAsync(client, user.Key)))!;
                callerAccountId = user.AccountId;
                callerUserId = user.UserId;
                response = await RemovePasskeyAsync(client, other.Key.Id, grant);
                break;
            }
            case "owner-requirement-off":
            {
                var (accountId, userId, key, _, jwt) = await OwnerWithPasskeysAsync(1);
                using var host = factory.WithWebHostBuilder(builder => builder.UseSetting("TwoFactor:RequireForOwners", "false"));
                var client = host.CreateClient(TestHarness.Cookieless(factory));
                client.DefaultRequestHeaders.Authorization = new("Bearer", jwt);
                var grant = (await GrantOf(await StepUpWithKeyAsync(client, key)))!;
                callerAccountId = accountId;
                callerUserId = userId;
                response = await RemovePasskeyAsync(client, other.Key.Id, grant);
                break;
            }
            default:
                throw new ArgumentOutOfRangeException(nameof(callerKind), callerKind, null);
        }

        Assert.Equal((HttpStatusCode.NotFound, PasskeyErrorCodes.NotFound), await TitleOf(response));
        Assert.Equal((expectedCallerPasskeys, expectedCallerPasskeys), await factory.PasskeyStateAsync(callerAccountId, callerUserId));
        Assert.Equal((1, 1), await factory.PasskeyStateAsync(other.AccountId, other.UserId));
        Assert.Empty(await AuditRowsAsync(callerAccountId, callerUserId, AuditActions.UserPasskeyRemoved));
        Assert.Empty(await AuditRowsAsync(other.AccountId, other.UserId, AuditActions.UserPasskeyRemoved));
    }
}
