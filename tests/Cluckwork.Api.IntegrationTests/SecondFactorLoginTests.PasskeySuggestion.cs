using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Access.Users;
using Cluckwork.Domain.Modules.Farm.Contracts;
using Cluckwork.Infrastructure.Modules.Access.Identity;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Cluckwork.Api.IntegrationTests;

// #1444 (record 1282 G10.1): server half of the one-time passkey suggestion
// after a password sign-in.
public sealed partial class SecondFactorLoginTests
{
    private const string PasskeySuggestionPath = PasskeysPath + "/suggestion";

    private static async Task<bool> ReadSuggestAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("suggest").GetBoolean();
    }

    private Task<DateTimeOffset?> SuggestedAtAsync(Guid accountId, Guid userId) =>
        factory.WithTenantScopeAsync(accountId, db => db.Users.AsNoTracking()
            .Where(u => u.Id == userId).Select(u => u.PasskeySuggestedAt).SingleAsync());

    // G10.1: any non-Owner role with no passkey sees suggest: true when
    // passkeys are on; marking shown stamps PasskeySuggestedAt once from the
    // host clock, needs no Idempotency-Key, stores no idempotency record,
    // writes no audit or security event, and turns suggest false across devices.
    [Theory]
    [InlineData(Roles.Manager)]
    [InlineData(Roles.Sales)]
    [InlineData(Roles.ReadOnly)]
    [InlineData(null)]
    public async Task AnEligibleNonOwner_GetsSuggestTrue_ThenMarkingShownEndsItAcrossDevices_WithNoAuditOrIdempotencyRecord(string? role)
    {
        var (accountId, _, _) = await FarmWithOwnerAsync();
        var email = $"suggest-role-{Guid.NewGuid():N}@test.local";
        await factory.SeedUserAsync(accountId, email, role);
        var userId = await UserIdAsync(accountId, email);
        var deviceA = factory.CreateAuthedClient((await factory.LoginAsync(email)).AccessToken);
        var deviceB = factory.CreateAuthedClient((await factory.LoginAsync(email)).AccessToken);
        var recordsBefore = await IdempotencyRecordsAsync(accountId);
        var auditBefore = await factory.WithTenantScopeAsync(accountId, db => db.AuditEvents.CountAsync(e => e.EntityId == userId));
        var eventsBefore = factory.Sink.Events.Count;
        factory.Clock.Freeze();
        var markedAt = factory.Clock.GetUtcNow();

        Assert.Null(await SuggestedAtAsync(accountId, userId));
        Assert.True(await ReadSuggestAsync(await deviceA.GetAsync(PasskeySuggestionPath)));
        Assert.True(await ReadSuggestAsync(await deviceB.GetAsync(PasskeySuggestionPath)));

        var marked = await deviceA.PostAsync(PasskeySuggestionPath, null);

        Assert.Equal(HttpStatusCode.NoContent, marked.StatusCode);
        Assert.Equal(markedAt, await SuggestedAtAsync(accountId, userId));
        Assert.False(await ReadSuggestAsync(await deviceA.GetAsync(PasskeySuggestionPath)));
        Assert.False(await ReadSuggestAsync(await deviceB.GetAsync(PasskeySuggestionPath)));
        Assert.Equal(recordsBefore, await IdempotencyRecordsAsync(accountId));
        Assert.Equal(auditBefore, await factory.WithTenantScopeAsync(accountId, db => db.AuditEvents.CountAsync(e => e.EntityId == userId)));
        Assert.DoesNotContain(factory.Sink.Events.Skip(eventsBefore), e => e.Properties.ContainsKey("SecurityEvent"));
    }

    // Marking shown is idempotent across repeats and concurrent requests, keeps
    // the original timestamp, and rotates ConcurrencyStamp so a stale tracked
    // UserManager save cannot clear PasskeySuggestedAt back to null (#1274 G3.19).
    [Fact]
    public async Task MarkingShown_IsIdempotentUnderRepeatsAndConcurrency_AndRotatesConcurrencyStamp()
    {
        var (_, accountId, userId, client, _) = await SignedInPlainAsync(asOwner: false);
        factory.Clock.Freeze();
        var firstAt = factory.Clock.GetUtcNow();

        // Load a stale tracked ApplicationUser before marking shown.
        using var staleScope = factory.Services.CreateScope().ResolveTenantAndActor(accountId, userId);
        var staleManager = staleScope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var staleUser = await staleScope.ServiceProvider.GetRequiredService<AppDbContext>().Users
            .SingleAsync(u => u.Id == userId && u.AccountId == accountId);
        Assert.Null(staleUser.PasskeySuggestedAt);

        var concurrent = await Task.WhenAll(
            client.PostAsync(PasskeySuggestionPath, null),
            client.PostAsync(PasskeySuggestionPath, null));
        Assert.All(concurrent, r => Assert.Equal(HttpStatusCode.NoContent, r.StatusCode));
        Assert.Equal(firstAt, await SuggestedAtAsync(accountId, userId));

        factory.Clock.Advance(TimeSpan.FromHours(1));
        var repeat = await client.PostAsync(PasskeySuggestionPath, null);
        Assert.Equal(HttpStatusCode.NoContent, repeat.StatusCode);
        Assert.Equal(firstAt, await SuggestedAtAsync(accountId, userId));

        // A stale full-entity update must fail concurrency rather than clearing PasskeySuggestedAt.
        staleUser.DisplayName = "Stale Write";
        var staleSave = await staleManager.UpdateAsync(staleUser);
        Assert.False(staleSave.Succeeded);
        Assert.Contains(staleSave.Errors, e => e.Code == "ConcurrencyFailure");
        Assert.Equal(firstAt, await SuggestedAtAsync(accountId, userId));
    }

    // G10.1: a user with an authenticator app and no passkey (Manager or Owner)
    // is eligible because an enrolled Owner sees no Owner-requirement notice.
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task AnAuthenticatorAppUserWithNoPasskey_GetsSuggestTrue_ForManagerAndOwner(bool asOwner)
    {
        var (email, _) = await SeedEnrolledAsync(asOwner: asOwner);
        var client = factory.CreateAuthedClient((await factory.LoginAsync(email)).AccessToken);

        Assert.True(await ReadSuggestAsync(await client.GetAsync(PasskeySuggestionPath)));
    }

    // G10.1: a user who already has a passkey (and after a passkey sign-in)
    // gets suggest: false.
    [Fact]
    public async Task AUserWithAPasskey_AndAfterAPasskeySignIn_GetsSuggestFalse()
    {
        var (_, client, _) = await SignedInPasskeyUserAsync();

        Assert.False(await ReadSuggestAsync(await client.GetAsync(PasskeySuggestionPath)));
    }

    // Record 1282 G10.1 (maintainer decision 2026-12-03, strict single writer):
    // registering a passkey on Account -> Security does not write
    // PasskeySuggestedAt; removing all passkeys later leaves it null.
    [Fact]
    public async Task RegisteringAPasskey_DoesNotWritePasskeySuggestedAt()
    {
        var (_, accountId, userId, client, _) = await SignedInPlainAsync(asOwner: false);
        var key = new SoftwareAuthenticator();

        var registered = await RegisterPasskeyAsync(client, key);
        Assert.Equal(HttpStatusCode.OK, registered.StatusCode);
        var fresh = factory.CreateAuthedClient((await TestHarness.ReadTokensAsync(registered)).AccessToken);

        Assert.Null(await SuggestedAtAsync(accountId, userId));
        Assert.False(await ReadSuggestAsync(await fresh.GetAsync(PasskeySuggestionPath)));

        var grant = await GrantOf(await StepUpWithKeyAsync(fresh, key));
        var removed = await RemovePasskeyAsync(fresh, key.Id, grant);
        Assert.Equal(HttpStatusCode.OK, removed.StatusCode);
        var afterRemove = factory.CreateAuthedClient((await TestHarness.ReadTokensAsync(removed)).AccessToken);

        Assert.Null(await SuggestedAtAsync(accountId, userId));
        Assert.True(await ReadSuggestAsync(await afterRemove.GetAsync(PasskeySuggestionPath)));
    }

    // G10.1: an unenrolled Owner seeing the Owner-requirement notice (within
    // grace while RequireForOwners is on) gets suggest: false without stamping
    // PasskeySuggestedAt; past the deadline both routes answer 403
    // Auth.TwoFactorEnrolmentRequired; with RequireForOwners off the Owner gets
    // suggest: true.
    [Fact]
    public async Task AnUnenrolledOwner_GetsFalseDuringGrace_403PastDeadline_AndTrueWhenRequirementOff()
    {
        var (_, accountId, userId, client, session) = await SignedInPlainAsync(asOwner: true);

        Assert.False(await ReadSuggestAsync(await client.GetAsync(PasskeySuggestionPath)));
        Assert.Null(await SuggestedAtAsync(accountId, userId));

        using (var requirementOff = factory.WithWebHostBuilder(builder => builder.UseSetting("TwoFactor:RequireForOwners", "false")))
        {
            var offClient = requirementOff.CreateClient(TestHarness.Cookieless(factory));
            offClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session.AccessToken);
            Assert.True(await ReadSuggestAsync(await offClient.GetAsync(PasskeySuggestionPath)));
        }

        await factory.WithTenantScopeAsync(accountId, db => db.Users.Where(u => u.Id == userId)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.SecondFactorRequiredSince, factory.Clock.GetUtcNow().AddDays(-15))));

        Assert.Equal((HttpStatusCode.Forbidden, EnrolmentErrorCodes.EnrolmentRequired),
            await TitleOf(await client.GetAsync(PasskeySuggestionPath)));
        Assert.Equal((HttpStatusCode.Forbidden, EnrolmentErrorCodes.EnrolmentRequired),
            await TitleOf(await client.PostAsync(PasskeySuggestionPath, null)));
        Assert.Null(await SuggestedAtAsync(accountId, userId));
    }

    // G10.1: forced password change comes first (403 Auth.MustChangePassword on
    // both routes); immediately after change-password, the suggestion is offered.
    [Fact]
    public async Task ForcedPasswordChange_BlocksSuggestionUntilPasswordIsChanged()
    {
        var (accountId, _, _) = await FarmWithOwnerAsync();
        var email = $"suggest-forced-{Guid.NewGuid():N}@test.local";
        var userId = await factory.SeedUserPendingPasswordChangeAsync(accountId, email, Roles.Manager);
        var pendingClient = factory.CreateAuthedClient((await factory.LoginAsync(email)).AccessToken);

        Assert.Equal((HttpStatusCode.Forbidden, "Auth.MustChangePassword"),
            await TitleOf(await pendingClient.GetAsync(PasskeySuggestionPath)));
        Assert.Equal((HttpStatusCode.Forbidden, "Auth.MustChangePassword"),
            await TitleOf(await pendingClient.PostAsync(PasskeySuggestionPath, null)));
        Assert.Null(await SuggestedAtAsync(accountId, userId));

        var changed = await pendingClient.PostAsJsonAsync("/api/v1/auth/change-password",
            new { currentPassword = TestHarness.Password, newPassword = NewPassword });
        Assert.Equal(HttpStatusCode.OK, changed.StatusCode);
        var fresh = factory.CreateAuthedClient((await TestHarness.ReadTokensAsync(changed)).AccessToken);

        Assert.True(await ReadSuggestAsync(await fresh.GetAsync(PasskeySuggestionPath)));
        Assert.Equal(HttpStatusCode.NoContent, (await fresh.PostAsync(PasskeySuggestionPath, null)).StatusCode);
        Assert.NotNull(await SuggestedAtAsync(accountId, userId));
    }

    // Record 1282 decision 5 & G10.1 (maintainer decision 2026-12-03): a
    // mismatched host gets suggest: false on GET and 404 Passkeys.Off (writing
    // nothing) on POST; a matching host with a port succeeds.
    [Fact]
    public async Task MismatchedHost_RefusesMarkShownWith404Off_AndMatchingHostWithPortSucceeds()
    {
        var (_, accountId, userId, client, _) = await SignedInPlainAsync(asOwner: false);

        var mismatchedGet = await client.SendAsync(AtHost(HttpMethod.Get, PasskeySuggestionPath, "cluckwork.test"));
        var mismatchedPost = await client.SendAsync(AtHost(HttpMethod.Post, PasskeySuggestionPath, "cluckwork.test"));

        Assert.False(await ReadSuggestAsync(mismatchedGet));
        Assert.Equal((HttpStatusCode.NotFound, PasskeyErrorCodes.Off), await TitleOf(mismatchedPost));
        Assert.Null(await SuggestedAtAsync(accountId, userId));

        var portGet = await client.SendAsync(AtHost(HttpMethod.Get, PasskeySuggestionPath, "localhost:8443"));
        var portPost = await client.SendAsync(AtHost(HttpMethod.Post, PasskeySuggestionPath, "localhost:8443"));

        Assert.True(await ReadSuggestAsync(portGet));
        Assert.Equal(HttpStatusCode.NoContent, portPost.StatusCode);
        Assert.NotNull(await SuggestedAtAsync(accountId, userId));
    }

    // Tenant isolation + auth boundary: PasskeySuggestionService requires the
    // user's resolved tenant; anonymous and connected-app callers get 401;
    // marking shown for one user touches no other user in the same or another farm.
    [Fact]
    public async Task PasskeySuggestion_EnforcesTenantIsolation_AndSessionAuthOnly()
    {
        var (_, accountA, userA, clientA, sessionA) = await SignedInPlainAsync(asOwner: false);
        var peerEmail = $"suggest-peer-{Guid.NewGuid():N}@test.local";
        await factory.SeedUserAsync(accountA, peerEmail, Roles.Manager);
        var peerUserId = await UserIdAsync(accountA, peerEmail);
        var peerClient = factory.CreateAuthedClient((await factory.LoginAsync(peerEmail)).AccessToken);
        var (_, accountB, userB, clientB, _) = await SignedInPlainAsync(asOwner: false);
        var appToken = await ConnectedAppToken.IssueAsync(factory, sessionA.AccessToken);

        Assert.Equal(HttpStatusCode.Unauthorized, (await Anonymous().GetAsync(PasskeySuggestionPath)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Anonymous().PostAsync(PasskeySuggestionPath, null)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await ConnectedAppToken.Client(factory, appToken).GetAsync(PasskeySuggestionPath)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await ConnectedAppToken.Client(factory, appToken).PostAsync(PasskeySuggestionPath, null)).StatusCode);

        // Unresolved tenant and wrong tenant both throw and change nothing.
        using (var unresolved = factory.Services.CreateScope())
        {
            var svc = unresolved.ServiceProvider.GetRequiredService<IPasskeySuggestion>();
            await Assert.ThrowsAsync<InvalidOperationException>(() => svc.ShouldSuggestAsync(accountA, userA, "localhost", false));
            await Assert.ThrowsAsync<InvalidOperationException>(() => svc.MarkSuggestedAsync(accountA, userA, "localhost"));
        }
        using (var wrongTenant = factory.Services.CreateScope().ResolveTenantAndActor(accountB, userB))
        {
            var svc = wrongTenant.ServiceProvider.GetRequiredService<IPasskeySuggestion>();
            await Assert.ThrowsAsync<InvalidOperationException>(() => svc.ShouldSuggestAsync(accountA, userA, "localhost", false));
            await Assert.ThrowsAsync<InvalidOperationException>(() => svc.MarkSuggestedAsync(accountA, userA, "localhost"));
        }
        Assert.Null(await SuggestedAtAsync(accountA, userA));
        Assert.True(await ReadSuggestAsync(await peerClient.GetAsync(PasskeySuggestionPath)));

        Assert.Equal(HttpStatusCode.NoContent, (await clientA.PostAsync(PasskeySuggestionPath, null)).StatusCode);
        Assert.NotNull(await SuggestedAtAsync(accountA, userA));
        Assert.Null(await SuggestedAtAsync(accountA, peerUserId));
        Assert.True(await ReadSuggestAsync(await peerClient.GetAsync(PasskeySuggestionPath)));
        Assert.Null(await SuggestedAtAsync(accountB, userB));
        Assert.True(await ReadSuggestAsync(await clientB.GetAsync(PasskeySuggestionPath)));
    }

    // Record 1282 G10.1 (#1444): own removal, Owner removal, clear-passkeys,
    // and recover-admin leave PasskeySuggestedAt intact.
    [Fact]
    public async Task PasskeyRemovalsClearPasskeysAndRecoverAdmin_PreservePasskeySuggestedAt()
    {
        var (accountId, _, owner) = await FarmWithOwnerAsync();
        var email = $"suggest-keep-{Guid.NewGuid():N}@test.local";
        await factory.SeedUserAsync(accountId, email, Roles.Manager);
        var userId = await UserIdAsync(accountId, email);
        var client = factory.CreateAuthedClient((await factory.LoginAsync(email)).AccessToken);
        factory.Clock.Freeze();
        var markedAt = factory.Clock.GetUtcNow();

        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsync(PasskeySuggestionPath, null)).StatusCode);
        Assert.Equal(markedAt, await SuggestedAtAsync(accountId, userId));

        // Own removal.
        var key = new SoftwareAuthenticator();
        var reg = await RegisterPasskeyAsync(client, key);
        Assert.Equal(HttpStatusCode.OK, reg.StatusCode);
        var fresh = factory.CreateAuthedClient((await TestHarness.ReadTokensAsync(reg)).AccessToken);
        var ownRemove = await RemovePasskeyAsync(fresh, key.Id, await GrantOf(await StepUpWithKeyAsync(fresh, key)));
        Assert.Equal(HttpStatusCode.OK, ownRemove.StatusCode);
        Assert.Equal(markedAt, await SuggestedAtAsync(accountId, userId));

        // Owner removal.
        await factory.SeedPasskeysAsync(accountId, userId, 1);
        var ownerRemove = await DeleteWithGrantAsync(owner, UserPasskeysPath(userId), await OwnerGrantAsync(owner));
        Assert.Equal(HttpStatusCode.NoContent, ownerRemove.StatusCode);
        Assert.Equal(markedAt, await SuggestedAtAsync(accountId, userId));

        // clear-passkeys service path.
        await factory.SeedPasskeysAsync(accountId, userId, 1);
        using (var clearScope = factory.Services.CreateScope())
        {
            var cleared = await clearScope.ServiceProvider.GetRequiredService<IPasskeyService>()
                .ClearPasskeysAsync(accountId, "test");
            Assert.Equal(1, cleared);
        }
        Assert.Equal(markedAt, await SuggestedAtAsync(accountId, userId));

        // recover-admin service path.
        using (var recoverScope = factory.Services.CreateScope())
        {
            var recovered = await recoverScope.ServiceProvider.GetRequiredService<AdminRecoveryService>()
                .RecoverAsync(email, accountId, "test");
            Assert.True(recovered.IsSuccess);
        }
        Assert.Equal(markedAt, await SuggestedAtAsync(accountId, userId));
    }
}
