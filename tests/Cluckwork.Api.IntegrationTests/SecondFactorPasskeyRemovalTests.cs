using System.Net;
using System.Text.Json;
using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Application.Common;
using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Access.Users;
using Cluckwork.Domain.Common;
using Cluckwork.Domain.Modules.Farm.Contracts;
using Cluckwork.Infrastructure.Modules.Access.Identity;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Cluckwork.Api.IntegrationTests;

// #1284: renaming and removing passkeys (record 1282 decisions 10 and 16),
// G7.5 and G7.13.
[Collection(SecondFactorCollection.Name)]
public sealed class SecondFactorPasskeyRemovalTests(SecondFactorFactory factory) : SecondFactorTestScope(factory)
{
    private static string UserPasskeysPath(Guid userId) => $"/api/v1/users/{userId}/passkeys";

    private static Task<HttpResponseMessage> RenamePasskeyAsync(HttpClient client, string id, string name) =>
        client.PatchAsJsonAsync($"{PasskeysPath}/{id}", new { name });

    // G7.5: a user's removal of their own passkey ends every other session and
    // connected app and keeps this device.
    [Fact]
    public async Task RemovingYourOwnPasskey_EndsEveryOtherSession_AndKeepsThisDevice()
    {
        var (factor, client, other, id) = await AppUserWithPasskeyAsync();
        var app = await ConnectedAppToken.IssueAsync(Factory, other.AccessToken, factor.RecoveryCodes[1]);
        var grant = await GrantOf(await StepUpAsync(client, TestHarness.Password, factor.RecoveryCodes[0]));

        var response = await RemovePasskeyAsync(client, id, grant);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var fresh = await TestHarness.ReadTokensAsync(response);
        Assert.Equal((0, 0), await Factory.PasskeyStateAsync(factor.AccountId, factor.UserId));
        Assert.Equal(HttpStatusCode.Unauthorized, (await GetMeAsync(other.AccessToken)).StatusCode);
        await AssertEverySessionAndAppEndedAsync(factor.AccountId, factor.UserId, freshRefreshRows: 1);
        Assert.Equal(HttpStatusCode.Unauthorized, await AppProbeAsync(app));
        Assert.Equal(HttpStatusCode.OK, (await GetMeAsync(fresh.AccessToken)).StatusCode);
        Assert.Single(await AuditRowsAsync(factor.AccountId, factor.UserId, AuditActions.UserPasskeyRemoved));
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
        await Factory.SeedUserAsync(accountId, email, Roles.Manager);
        var userId = await UserIdAsync(accountId, email);
        var key = new SoftwareAuthenticator();
        await Factory.SeedPasskeyAsync(accountId, userId, key);
        var client = Factory.CreateAuthedClient((await TestHarness.ReadTokensAsync(await SignInWithPasskeyAsync(key))).AccessToken);
        var grant = (await GrantOf(await StepUpWithKeyAsync(client, key)))!;
        Factory.BeforeCommand.Arm("FOR NO KEY UPDATE", async () =>
        {
            using var scope = Factory.Services.CreateScope().ResolveTenantAndActor(accountId, ownerId);
            var identity = scope.ServiceProvider.GetRequiredService<IUserAdministrationService>();
            var done = change == "disable"
                ? await identity.DisableUserAsync(accountId, userId, ownerId, "test")
                : await identity.SetUserPasswordAsync(accountId, userId, NewPassword);
            Assert.True(done.IsSuccess, change);
        });

        var response = await RemovePasskeyAsync(client, key.Id, grant);

        Assert.True(Factory.BeforeCommand.Fired, "the concurrent change never ran");
        Assert.Equal((HttpStatusCode.Unauthorized, CredentialErrorCodes.Superseded), await TitleOf(response));
        Assert.Equal((1, 1), await Factory.PasskeyStateAsync(accountId, userId));
        Assert.Empty(await AuditRowsAsync(accountId, userId, AuditActions.UserPasskeyRemoved));
    }

    // Renaming ends nothing and needs no grant.
    [Fact]
    public async Task RenamingAPasskey_ChangesOnlyItsName()
    {
        var (factor, client, other, id) = await AppUserWithPasskeyAsync();

        var response = await RenamePasskeyAsync(client, id, "  Work laptop  ");

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal([(id, (string?)"Work laptop")], await PasskeysOfAsync(factor.AccountId, factor.UserId));
        Assert.Equal(HttpStatusCode.OK, (await GetMeAsync(other.AccessToken)).StatusCode);
        var list = await (await client.GetAsync(PasskeysPath)).Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(list.GetProperty("enabled").GetBoolean());
        Assert.Equal("Work laptop", list.GetProperty("passkeys")[0].GetProperty("name").GetString());
    }

    // G7.13: another user's credential id, in this farm or another, answers
    // 404 and changes nothing.
    [Fact]
    public async Task RenamingOrRemovingAnotherUsersPasskey_Is404_AndChangesNothing()
    {
        var (factor, client, _, _) = await AppUserWithPasskeyAsync();
        var (_, accountId, userId, _, _) = await SignedInPlainAsync(asOwner: false);
        var sameFarmEmail = $"pk-{Guid.NewGuid():N}@test.local";
        await Factory.SeedUserAsync(factor.AccountId, sameFarmEmail, Roles.Manager);
        var sameFarmUser = await UserIdAsync(factor.AccountId, sameFarmEmail);
        await Factory.SeedPasskeysAsync(accountId, userId, 1);
        await Factory.SeedPasskeysAsync(factor.AccountId, sameFarmUser, 1);
        var targets = new[] { (accountId, userId), (factor.AccountId, sameFarmUser) };

        foreach (var ((targetAccount, targetUser), code) in targets.Zip(factor.RecoveryCodes))
        {
            var before = await PasskeysOfAsync(targetAccount, targetUser);
            var id = before.Single().Id;

            var renamed = await RenamePasskeyAsync(client, id, "Mine now");
            var removed = await RemovePasskeyAsync(client, id,
                await GrantOf(await StepUpAsync(client, TestHarness.Password, code)));

            Assert.Equal(HttpStatusCode.NotFound, renamed.StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, removed.StatusCode);
            Assert.Equal(before, await PasskeysOfAsync(targetAccount, targetUser));
            Assert.Equal((1, 1), await Factory.PasskeyStateAsync(targetAccount, targetUser));
        }
        Assert.Equal((1, 1), await Factory.PasskeyStateAsync(factor.AccountId, factor.UserId));
    }

    // G7.13: two concurrent removals of one passkey, made directly (over HTTP
    // the acting-epoch comparison refuses the second), remove it once. Both
    // reach the user-row lock before either deletes.
    [Fact]
    public async Task TwoConcurrentRemovalsOfOnePasskey_RemoveItOnce()
    {
        var (_, accountId, userId, _, _) = await SignedInPlainAsync(asOwner: false);
        await Factory.SeedPasskeysAsync(accountId, userId, 2);
        var credentialId = WebEncoders.Base64UrlDecode((await PasskeysOfAsync(accountId, userId))[0].Id);
        var arrived = 0;
        var both = new TaskCompletionSource();
        Factory.BeforeCommand.Arm("FOR NO KEY UPDATE", async () =>
        {
            if (Interlocked.Increment(ref arrived) == 2) both.SetResult();
            await both.Task.WaitAsync(TimeSpan.FromSeconds(10));
        }, times: 2);

        async Task<bool> RemoveAsync()
        {
            using var scope = Factory.Services.CreateScope().ResolveTenantAndActor(accountId, userId);
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var passkeys = scope.ServiceProvider.GetRequiredService<IPasskeyCredentials>();
            return await TestHarness.InTransactionAsync(db, ct => passkeys.RemoveAsync(accountId, userId, credentialId, ct));
        }

        var outcomes = await Task.WhenAll(Task.Run(RemoveAsync), Task.Run(RemoveAsync));

        Assert.Equal([false, true], outcomes.Order());
        Assert.Equal((1, 1), await Factory.PasskeyStateAsync(accountId, userId));
    }

    // G7.5: an Owner's removal ends every session of the target.
    [Fact]
    public async Task AnOwnersPasskeyRemoval_EndsEverySessionOfTheTarget()
    {
        var (accountId, ownerId, owner) = await FarmWithOwnerAsync();
        var email = $"pk-{Guid.NewGuid():N}@test.local";
        await Factory.SeedUserAsync(accountId, email, Roles.Manager);
        var userId = await UserIdAsync(accountId, email);
        // Signed in and app connected first: once a passkey is stored, neither
        // sign-in nor consent's step-up accepts the password alone (#1285, #1443).
        var session = await Factory.LoginAsync(email);
        var app = await ConnectedAppToken.IssueAsync(Factory, session.AccessToken);
        await Factory.SeedPasskeysAsync(accountId, userId, 2);

        var response = await SendWithGrantAsync(owner, HttpMethod.Delete, UserPasskeysPath(userId), await OwnerGrantAsync(owner));

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal((0, 0), await Factory.PasskeyStateAsync(accountId, userId));
        Assert.Equal(HttpStatusCode.Unauthorized, (await GetMeAsync(session.AccessToken)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await RefreshAsync(accountId, session.RefreshToken)).StatusCode);
        await AssertEverySessionAndAppEndedAsync(accountId, userId, freshRefreshRows: 0);
        Assert.Equal(HttpStatusCode.Unauthorized, await AppProbeAsync(app));
        var (actor, details) = Assert.Single(await AuditRowsAsync(accountId, userId, AuditActions.UserPasskeysRemovedByOwner));
        Assert.Equal(ownerId, actor);
        Assert.Equal(2, JsonDocument.Parse(details!).RootElement.GetProperty("count").GetInt32());
        var listed = await (await owner.GetAsync("/api/v1/users")).Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(0, listed.EnumerateArray().Single(u => u.GetProperty("id").GetGuid() == userId).GetProperty("passkeyCount").GetInt32());
    }

    // G7.5: the Owner's own id is refused before the grant is spent.
    [Fact]
    public async Task AnOwnersPasskeyRemoval_OfTheirOwnId_Is400_BeforeTheGrantIsSpent()
    {
        var (accountId, ownerId, owner) = await FarmWithOwnerAsync();
        var existing = new SoftwareAuthenticator();
        await Factory.SeedPasskeyAsync(accountId, ownerId, existing);
        var grant = (await GrantOf(await StepUpWithKeyAsync(owner, existing)))!;

        var response = await SendWithGrantAsync(owner, HttpMethod.Delete, UserPasskeysPath(ownerId), grant);

        Assert.Equal((HttpStatusCode.BadRequest, "Users.CannotRemoveOwnPasskeys"), await TitleOf(response));
        Assert.True((await ValidateGrantAsync(accountId, ownerId, grant)).IsSuccess, "the self-target 400 spent the grant");
        Assert.Equal((1, 1), await Factory.PasskeyStateAsync(accountId, ownerId));
    }

    // G7.5: another farm's user is 404, and an Owner demoted while the
    // request waits for the account lock is refused.
    [Fact]
    public async Task AnOwnersPasskeyRemoval_RefusesAnotherFarmsUser_AndADemotedActor()
    {
        var (accountId, ownerId, _) = await FarmWithOwnerAsync();
        var email = $"pk-{Guid.NewGuid():N}@test.local";
        await Factory.SeedUserAsync(accountId, email, Roles.Manager);
        var userId = await UserIdAsync(accountId, email);
        await Factory.SeedPasskeysAsync(accountId, userId, 1);
        var (_, _, otherFarmOwner) = await FarmWithOwnerAsync();
        var actorEmail = $"pk-owner2-{Guid.NewGuid():N}@test.local";
        await Factory.SeedUserAsync(accountId, actorEmail, Roles.Owner);
        var actorId = await UserIdAsync(accountId, actorEmail);
        var actor = Factory.CreateAuthedClient((await Factory.LoginAsync(actorEmail)).AccessToken);
        var actorGrant = await OwnerGrantAsync(actor);

        var byOtherFarm = await SendWithGrantAsync(otherFarmOwner, HttpMethod.Delete, UserPasskeysPath(userId), await OwnerGrantAsync(otherFarmOwner));
        Factory.BeforeCommand.Arm("FOR UPDATE", async () =>
        {
            using var scope = Factory.Services.CreateScope().ResolveTenantAndActor(accountId, ownerId);
            var done = await scope.ServiceProvider.GetRequiredService<IUserAdministrationService>()
                .ChangeUserRoleAsync(accountId, actorId, Roles.Manager, ownerId);
            Assert.True(done.IsSuccess);
        });
        var byDemoted = await SendWithGrantAsync(actor, HttpMethod.Delete, UserPasskeysPath(userId), actorGrant);

        Assert.Equal(HttpStatusCode.NotFound, byOtherFarm.StatusCode);
        Assert.True(Factory.BeforeCommand.Fired, "the concurrent demotion never ran");
        Assert.Equal((HttpStatusCode.Forbidden, AppError.Forbidden().Code), await TitleOf(byDemoted));
        Assert.Equal((1, 1), await Factory.PasskeyStateAsync(accountId, userId));
    }

    // The two-factor reset and an Owner's passkey removal lock the farm the
    // tenant resolves to, and refuse with the given farm's 404 when that is
    // another farm, before the actor check and before any write. The actor is
    // another farm's Owner, or the named farm's own Owner, whose actor check
    // would pass.
    [Theory]
    [InlineData("ResetTwoFactor", "other farm's Owner")]
    [InlineData("ResetTwoFactor", "own Owner")]
    [InlineData("RemovePasskeys", "other farm's Owner")]
    [InlineData("RemovePasskeys", "own Owner")]
    public async Task AnOwnersFactorReset_UnderAnotherFarmsTenant_IsNotFound_AndChangesNothing(string operation, string actor)
    {
        var (accountId, ownerId, _) = await FarmWithOwnerAsync();
        var email = $"pk-{Guid.NewGuid():N}@test.local";
        await Factory.SeedUserAsync(accountId, email, Roles.Manager);
        var userId = await UserIdAsync(accountId, email);
        await Factory.EnrolTwoFactorAsync(email);
        await StartEnrolmentAsync(accountId, userId);
        await Factory.SeedPasskeysAsync(accountId, userId, 1);
        var (otherFarm, otherOwnerId, _) = await FarmWithOwnerAsync();
        var actingUserId = actor == "own Owner" ? ownerId : otherOwnerId;
        var rowsBefore = await TwoFactorRowsAsync(accountId, userId);
        var factorBefore = await FactorStateAsync(accountId, userId);
        Assert.Contains(ProtectedTwoFactorValue.PendingAuthenticator.RowName, rowsBefore);

        using var scope = Factory.Services.CreateScope().ResolveTenantAndActor(otherFarm, actingUserId);
        var result = operation switch
        {
            "ResetTwoFactor" => await scope.ServiceProvider.GetRequiredService<IUserAdministrationService>()
                .ResetUserTwoFactorAsync(accountId, userId, actingUserId),
            "RemovePasskeys" => await scope.ServiceProvider.GetRequiredService<IPasskeyService>()
                .RemoveUserPasskeysAsync(accountId, userId, actingUserId),
            _ => throw new ArgumentOutOfRangeException(nameof(operation)),
        };

        Assert.Equal(Error.NotFound("Accounts", accountId).Code, result.Error.Code);
        Assert.Equal(rowsBefore.Order(), (await TwoFactorRowsAsync(accountId, userId)).Order());
        Assert.Equal(factorBefore, await FactorStateAsync(accountId, userId));
        Assert.Equal((1, 1), await Factory.PasskeyStateAsync(accountId, userId));
        foreach (var farm in new[] { accountId, otherFarm })
        {
            Assert.Empty(await AuditRowsAsync(farm, userId, AuditActions.UserTwoFactorReset));
            Assert.Empty(await AuditRowsAsync(farm, userId, AuditActions.UserPasskeysRemovedByOwner));
        }
    }

    // G7.10: an Owner's password reset and the user's own password change
    // leave every passkey.
    [Fact]
    public async Task APasswordResetOrChange_LeavesEveryPasskey()
    {
        var (accountId, _, owner) = await FarmWithOwnerAsync();
        var email = $"pk-{Guid.NewGuid():N}@test.local";
        await Factory.SeedUserAsync(accountId, email, Roles.Manager);
        var userId = await UserIdAsync(accountId, email);
        // A real passkey, so the user signs in after the reset: the password
        // alone gets the second step once a passkey is stored (#1285).
        var key = new SoftwareAuthenticator();
        Assert.Equal(HttpStatusCode.OK, (await RegisterPasskeyAsync(
            Factory.CreateAuthedClient((await Factory.LoginAsync(email)).AccessToken), key)).StatusCode);
        await Factory.SeedPasskeysAsync(accountId, userId, 1);
        var before = await PasskeysOfAsync(accountId, userId);

        var reset = new HttpRequestMessage(HttpMethod.Put, $"/api/v1/users/{userId}/password")
        {
            Content = JsonContent.Create(new { newPassword = TestHarness.Password }),
        };
        reset.Headers.Add(Modules.Access.Auth.AuthEndpoints.StepUpHeaderName, await OwnerGrantAsync(owner));
        reset.Headers.Add("Idempotency-Key", Guid.NewGuid().ToString());
        Assert.Equal(HttpStatusCode.NoContent, (await owner.SendAsync(reset)).StatusCode);
        var signedIn = await SignInWithPasskeyAsync(key);
        Assert.Equal(HttpStatusCode.OK, signedIn.StatusCode);
        var user = Factory.CreateAuthedClient((await TestHarness.ReadTokensAsync(signedIn)).AccessToken);
        var change = await ChangePasswordWithKeyAsync(user, TestHarness.Password, NewPassword, key);

        Assert.Equal(HttpStatusCode.OK, change.StatusCode);
        Assert.Equal(before, await PasskeysOfAsync(accountId, userId));
        Assert.Equal((2, 2), await Factory.PasskeyStateAsync(accountId, userId));
    }

    // A name with a control character is a 400 at registration and
    // rename, before anything is saved or consumed.
    [Fact]
    public async Task APasskeyNameWithAControlCharacter_Is400_AtRegistrationAndRename()
    {
        var (factor, client, _, id) = await AppUserWithPasskeyAsync();
        var grant = await GrantOf(await StepUpAsync(client, TestHarness.Password, factor.RecoveryCodes[0]));
        var ceremony = await StartPasskeyAsync(client);

        var registered = await FinishPasskeyAsync(client, grant, ceremony.Id, new SoftwareAuthenticator().Attest(ceremony.Options), "Pho\0ne");
        var renamed = await RenamePasskeyAsync(client, id, "Lap\ntop");

        Assert.Equal(HttpStatusCode.BadRequest, registered.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, renamed.StatusCode);
        Assert.Equal((1, 1), await Factory.PasskeyStateAsync(factor.AccountId, factor.UserId));
        Assert.True(await CeremonyExistsAsync(ceremony.Id), "a refused name consumed the ceremony");
        Assert.Equal([(id, (string?)"Seeded 0")], await PasskeysOfAsync(factor.AccountId, factor.UserId));
    }
}
