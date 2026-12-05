using System.Net;
using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Application.Common;
using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Access.Users;
using Cluckwork.Domain.Common;
using Microsoft.Extensions.DependencyInjection;

namespace Cluckwork.Api.IntegrationTests;

// #1443 (record 1282 decisions 10 and 18): an Owner keeps at least one second
// factor (the app or a passkey) while TwoFactor:RequireForOwners is on (G9.5).
[Collection(SecondFactorCollection.Name)]
public sealed class SecondFactorOwnerLastFactorTests(SecondFactorFactory factory) : SecondFactorTestScope(factory)
{
    private async Task<(EnrolledFactor Factor, SoftwareAuthenticator Key, HttpClient Client)> OwnerWithAppAndPasskeyAsync()
    {
        var (email, factor) = await SeedEnrolledAsync();
        var key = new SoftwareAuthenticator();
        await Factory.SeedPasskeyAsync(factor.AccountId, factor.UserId, key);
        var client = Factory.CreateAuthedClient((await Factory.LoginAsync(email)).AccessToken);
        return (factor, key, client);
    }

    // G9.5: an Owner with one passkey and no app cannot remove it; the 409
    // comes before the grant is spent and changes nothing.
    [Fact]
    public async Task AnOwnerWithOnePasskeyAndNoApp_CannotRemoveTheirLastPasskey_AndGrantStaysUnspent()
    {
        var (owner, client, _) = await SignedInPasskeyUserAsync(asOwner: true);
        var grant = (await GrantOf(await StepUpWithKeyAsync(client, owner.Key)))!;

        var response = await RemovePasskeyAsync(client, owner.Key.Id, grant);

        Assert.Equal((HttpStatusCode.Conflict, PasskeyErrorCodes.LastFactor), await TitleOf(response));
        Assert.Equal((1, 1), await Factory.PasskeyStateAsync(owner.AccountId, owner.UserId));
        Assert.Empty(await AuditRowsAsync(owner.AccountId, owner.UserId, AuditActions.UserPasskeyRemoved));
        Assert.True((await ValidateGrantAsync(owner.AccountId, owner.UserId, grant)).IsSuccess, "the refusal spent the grant");
    }

    // G9.5: an Owner with two passkeys and no app can remove the first, and is
    // refused on the last with the grant unspent.
    [Fact]
    public async Task AnOwnerWithTwoPasskeysAndNoApp_CanRemoveOne_AndCannotRemoveTheLast()
    {
        var (owner, client, _) = await SignedInPasskeyUserAsync(asOwner: true);
        var second = new SoftwareAuthenticator();
        await Factory.SeedPasskeyAsync(owner.AccountId, owner.UserId, second);
        var firstGrant = (await GrantOf(await StepUpWithKeyAsync(client, owner.Key)))!;

        var removed = await RemovePasskeyAsync(client, second.Id, firstGrant);

        Assert.Equal(HttpStatusCode.OK, removed.StatusCode);
        var fresh = Factory.CreateAuthedClient((await TestHarness.ReadTokensAsync(removed)).AccessToken);
        Assert.Equal((1, 1), await Factory.PasskeyStateAsync(owner.AccountId, owner.UserId));

        var lastGrant = (await GrantOf(await StepUpWithKeyAsync(fresh, owner.Key)))!;
        var refused = await RemovePasskeyAsync(fresh, owner.Key.Id, lastGrant);

        Assert.Equal((HttpStatusCode.Conflict, PasskeyErrorCodes.LastFactor), await TitleOf(refused));
        Assert.Equal((1, 1), await Factory.PasskeyStateAsync(owner.AccountId, owner.UserId));
        Assert.Single(await AuditRowsAsync(owner.AccountId, owner.UserId, AuditActions.UserPasskeyRemoved));
        Assert.True((await ValidateGrantAsync(owner.AccountId, owner.UserId, lastGrant)).IsSuccess, "the refusal spent the grant");
    }

    // G9.5: an Owner with both the app and one passkey can remove either
    // factor, keeping the other, and is then refused on the remaining one.
    [Theory]
    [InlineData("turn-off")]
    [InlineData("remove-passkey")]
    public async Task AnOwnerWithAppAndOnePasskey_CanRemoveEitherFactor_KeepingTheOther(string firstAction)
    {
        var (factor, key, client) = await OwnerWithAppAndPasskeyAsync();
        var grant = (await GrantOf(await StepUpWithKeyAsync(client, key)))!;

        if (firstAction == "turn-off")
        {
            var turnedOff = await SendWithGrantAsync(client, HttpMethod.Delete, TwoFactorPath, grant);
            Assert.Equal(HttpStatusCode.OK, turnedOff.StatusCode);
            var fresh = Factory.CreateAuthedClient((await TestHarness.ReadTokensAsync(turnedOff)).AccessToken);
            Assert.False((await FactorStateAsync(factor.AccountId, factor.UserId)).Enabled);
            Assert.Equal((1, 1), await Factory.PasskeyStateAsync(factor.AccountId, factor.UserId));
            Assert.Single(await AuditRowsAsync(factor.AccountId, factor.UserId, AuditActions.UserTwoFactorDisabled));

            var remainingGrant = (await GrantOf(await StepUpWithKeyAsync(fresh, key)))!;
            var refused = await RemovePasskeyAsync(fresh, key.Id, remainingGrant);
            Assert.Equal((HttpStatusCode.Conflict, PasskeyErrorCodes.LastFactor), await TitleOf(refused));
            Assert.Equal((1, 1), await Factory.PasskeyStateAsync(factor.AccountId, factor.UserId));
            Assert.True((await ValidateGrantAsync(factor.AccountId, factor.UserId, remainingGrant)).IsSuccess, "the refusal spent the grant");
        }
        else
        {
            var removed = await RemovePasskeyAsync(client, key.Id, grant);
            Assert.Equal(HttpStatusCode.OK, removed.StatusCode);
            var fresh = Factory.CreateAuthedClient((await TestHarness.ReadTokensAsync(removed)).AccessToken);
            Assert.True((await FactorStateAsync(factor.AccountId, factor.UserId)).Enabled);
            Assert.Equal((0, 0), await Factory.PasskeyStateAsync(factor.AccountId, factor.UserId));
            Assert.Single(await AuditRowsAsync(factor.AccountId, factor.UserId, AuditActions.UserPasskeyRemoved));

            var remainingGrant = (await GrantOf(await StepUpAsync(fresh, TestHarness.Password, factor.RecoveryCodes[0])))!;
            var refused = await SendWithGrantAsync(fresh, HttpMethod.Delete, TwoFactorPath, remainingGrant);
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
        var (owner, _, jwt) = await SignedInPasskeyUserAsync(asOwner: true);
        using var host = Factory.WithWebHostBuilder(builder => builder.UseSetting("TwoFactor:RequireForOwners", "false"));
        var client = host.CreateClient(TestHarness.Cookieless(Factory));
        client.DefaultRequestHeaders.Authorization = new("Bearer", jwt);
        var grant = (await GrantOf(await StepUpWithKeyAsync(client, owner.Key)))!;

        var response = await RemovePasskeyAsync(client, owner.Key.Id, grant);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal((0, 0), await Factory.PasskeyStateAsync(owner.AccountId, owner.UserId));
        Assert.Single(await AuditRowsAsync(owner.AccountId, owner.UserId, AuditActions.UserPasskeyRemoved));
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
        Assert.Equal((0, 0), await Factory.PasskeyStateAsync(user.AccountId, user.UserId));
        Assert.Single(await AuditRowsAsync(user.AccountId, user.UserId, AuditActions.UserPasskeyRemoved));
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
        var (factor, key, client) = await OwnerWithAppAndPasskeyAsync();
        var turnOffGrant = (await GrantOf(await StepUpWithKeyAsync(client, key)))!;
        var removeGrant = (await GrantOf(await StepUpWithKeyAsync(client, key)))!;

        var paused = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var release = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        Factory.BeforeCommand.Arm("FOR NO KEY UPDATE", async () =>
        {
            paused.SetResult();
            await release.Task.WaitAsync(TimeSpan.FromSeconds(10));
        });

        var loserTask = order == "turn-off-first"
            ? RemovePasskeyAsync(client, key.Id, removeGrant)
            : SendWithGrantAsync(client, HttpMethod.Delete, TwoFactorPath, turnOffGrant);
        HttpResponseMessage winner;
        try
        {
            await paused.Task.WaitAsync(TimeSpan.FromSeconds(10));
            winner = order == "turn-off-first"
                ? await SendWithGrantAsync(client, HttpMethod.Delete, TwoFactorPath, turnOffGrant)
                : await RemovePasskeyAsync(client, key.Id, removeGrant);
        }
        finally
        {
            release.TrySetResult();
        }
        var loser = await loserTask;

        Assert.True(Factory.BeforeCommand.Fired, "the paused request never reached the user-row lock");
        Assert.Equal(HttpStatusCode.OK, winner.StatusCode);
        Assert.Equal((HttpStatusCode.Unauthorized, CredentialErrorCodes.Superseded), await TitleOf(loser));

        var enabled = (await FactorStateAsync(factor.AccountId, factor.UserId)).Enabled;
        var (passkeyCount, passkeyRows) = await Factory.PasskeyStateAsync(factor.AccountId, factor.UserId);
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

    // The locked checks in UserFactorManagementService and PasskeyService enforce the
    // last-factor rule under the user-row lock independently of SelfServiceFactorsContract's
    // early read, mapping directly to Auth.OwnerCannotTurnOffTwoFactor and Auth.LastFactor.
    [Fact]
    public async Task TheLockedChecks_RefuseLeavingNoFactor_WhenKeepLastFactorIsTrue()
    {
        var (_, appFactor) = await SeedEnrolledAsync();
        var appEpoch = (await FactorStateAsync(appFactor.AccountId, appFactor.UserId)).Epoch;
        var owner = await PasskeyUserAsync(asOwner: true);
        var pkEpoch = (await FactorStateAsync(owner.AccountId, owner.UserId)).Epoch;

        Result<TokenPair?> turnOff;
        using (var scope = Factory.Services.CreateScope().ResolveTenantAndActor(appFactor.AccountId, appFactor.UserId))
            turnOff = await scope.ServiceProvider.GetRequiredService<IUserFactorManagementService>()
                .TurnOffTwoFactorAsync(appFactor.AccountId, appFactor.UserId, appEpoch, keepLastFactor: true);

        Result<TokenPair> remove;
        using (var scope = Factory.Services.CreateScope().ResolveTenantAndActor(owner.AccountId, owner.UserId))
            remove = await scope.ServiceProvider.GetRequiredService<IPasskeyService>()
                .RemovePasskeyAsync(owner.AccountId, owner.UserId, pkEpoch, owner.Key.CredentialId, keepLastFactor: true);

        Assert.True(turnOff.IsFailure);
        Assert.Equal(EnrolmentErrorCodes.OwnerCannotTurnOff, turnOff.Error.Code);
        Assert.True((await FactorStateAsync(appFactor.AccountId, appFactor.UserId)).Enabled);
        Assert.True(remove.IsFailure);
        Assert.Equal(PasskeyErrorCodes.LastFactor, remove.Error.Code);
        Assert.Equal((1, 1), await Factory.PasskeyStateAsync(owner.AccountId, owner.UserId));
    }

    // #1443 (maintainer, 2026-12-01): the pre-grant read checks the caller's
    // factors, not the credential ID, so an Owner with one passkey and no app
    // gets 409 Auth.LastFactor (grant unspent) for any valid credential ID,
    // theirs or not.
    [Fact]
    public async Task AnOwnerWithOnePasskeyAndNoApp_SendingAnotherCredentialId_Gets409LastFactor_AndGrantStaysUnspent()
    {
        var (owner, client, _) = await SignedInPasskeyUserAsync(asOwner: true);
        var other = await PasskeyUserAsync();
        var grant = (await GrantOf(await StepUpWithKeyAsync(client, owner.Key)))!;

        var response = await RemovePasskeyAsync(client, other.Key.Id, grant);

        Assert.Equal((HttpStatusCode.Conflict, PasskeyErrorCodes.LastFactor), await TitleOf(response));
        Assert.True((await ValidateGrantAsync(owner.AccountId, owner.UserId, grant)).IsSuccess, "the refusal spent the grant");
        Assert.Equal((1, 1), await Factory.PasskeyStateAsync(owner.AccountId, owner.UserId));
        Assert.Equal((1, 1), await Factory.PasskeyStateAsync(other.AccountId, other.UserId));
        Assert.Empty(await AuditRowsAsync(owner.AccountId, owner.UserId, AuditActions.UserPasskeyRemoved));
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
                var (factor, key, client) = await OwnerWithAppAndPasskeyAsync();
                var grant = (await GrantOf(await StepUpWithKeyAsync(client, key)))!;
                callerAccountId = factor.AccountId;
                callerUserId = factor.UserId;
                response = await RemovePasskeyAsync(client, other.Key.Id, grant);
                break;
            }
            case "owner-with-zero-passkeys-and-no-app":
            {
                var email = $"pk-owner-zero-{Guid.NewGuid():N}@test.local";
                callerAccountId = await Factory.SeedAccountWithUserAsync(email);
                callerUserId = await UserIdAsync(callerAccountId, email);
                var client = Factory.CreateAuthedClient((await Factory.LoginAsync(email)).AccessToken);
                var grant = (await GrantOf(await StepUpAsync(client, TestHarness.Password)))!;
                expectedCallerPasskeys = 0;
                response = await RemovePasskeyAsync(client, other.Key.Id, grant);
                break;
            }
            case "owner-with-two-passkeys-and-no-app":
            {
                var (owner, client, _) = await SignedInPasskeyUserAsync(asOwner: true);
                await Factory.SeedPasskeyAsync(owner.AccountId, owner.UserId, new SoftwareAuthenticator());
                var grant = (await GrantOf(await StepUpWithKeyAsync(client, owner.Key)))!;
                callerAccountId = owner.AccountId;
                callerUserId = owner.UserId;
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
                var (owner, _, jwt) = await SignedInPasskeyUserAsync(asOwner: true);
                using var host = Factory.WithWebHostBuilder(builder => builder.UseSetting("TwoFactor:RequireForOwners", "false"));
                var client = host.CreateClient(TestHarness.Cookieless(Factory));
                client.DefaultRequestHeaders.Authorization = new("Bearer", jwt);
                var grant = (await GrantOf(await StepUpWithKeyAsync(client, owner.Key)))!;
                callerAccountId = owner.AccountId;
                callerUserId = owner.UserId;
                response = await RemovePasskeyAsync(client, other.Key.Id, grant);
                break;
            }
            default:
                throw new ArgumentOutOfRangeException(nameof(callerKind), callerKind, null);
        }

        Assert.Equal((HttpStatusCode.NotFound, PasskeyErrorCodes.NotFound), await TitleOf(response));
        Assert.Equal((expectedCallerPasskeys, expectedCallerPasskeys), await Factory.PasskeyStateAsync(callerAccountId, callerUserId));
        Assert.Equal((1, 1), await Factory.PasskeyStateAsync(other.AccountId, other.UserId));
        Assert.Empty(await AuditRowsAsync(callerAccountId, callerUserId, AuditActions.UserPasskeyRemoved));
        Assert.Empty(await AuditRowsAsync(other.AccountId, other.UserId, AuditActions.UserPasskeyRemoved));
    }
}
