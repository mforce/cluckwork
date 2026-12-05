using System.Net;
using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Application.Common;
using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Access.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Cluckwork.Api.IntegrationTests;

// #1280: the user turns their own two-factor off (#1274 decision 8), G5.1.
[Collection(SecondFactorCollection.Name)]
public sealed class SecondFactorTurnOffTests(SecondFactorFactory factory) : SecondFactorTestScope(factory)
{
    // G5.1
    [Fact]
    public async Task TurningTwoFactorOff_EndsTheFactorAndEveryOtherSession_AndKeepsTheActingOne()
    {
        var (email, factor) = await SeedEnrolledAsync(asOwner: false);
        var other = await Factory.LoginAsync(email);
        var app = await ConnectedAppToken.IssueAsync(Factory, other.AccessToken, factor.RecoveryCodes[1]);
        var acting = await Factory.LoginAsync(email);
        await StartEnrolmentAsync(factor.AccountId, factor.UserId);
        var client = Factory.CreateAuthedClient(acting.AccessToken);
        var grant = await GrantOf(await StepUpAsync(client, TestHarness.Password, factor.RecoveryCodes[0]));
        var records = await IdempotencyRecordsAsync(factor.AccountId);

        var response = await SendWithGrantAsync(client, HttpMethod.Delete, TwoFactorPath, grant!);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var fresh = await TestHarness.ReadTokensAsync(response);
        Assert.Equal(records, await IdempotencyRecordsAsync(factor.AccountId));
        Assert.Empty(await TwoFactorRowsAsync(factor.AccountId, factor.UserId));
        Assert.Single(await AuditRowsAsync(factor.AccountId, factor.UserId, AuditActions.UserTwoFactorDisabled));
        Assert.Equal(HttpStatusCode.Unauthorized, (await GetMeAsync(other.AccessToken)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await GetMeAsync(acting.AccessToken)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await RefreshAsync(factor.AccountId, other.RefreshToken)).StatusCode);
        await AssertEverySessionAndAppEndedAsync(factor.AccountId, factor.UserId, freshRefreshRows: 1);
        Assert.Equal(HttpStatusCode.Unauthorized, await AppProbeAsync(app));
        Assert.Equal(HttpStatusCode.OK, (await GetMeAsync(fresh.AccessToken)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await RefreshAsync(factor.AccountId, fresh.RefreshToken)).StatusCode);
        // Login asks for no code.
        Assert.Equal(HttpStatusCode.OK, (await Factory.TryLoginAsync(email, TestHarness.Password)).StatusCode);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task TurningTwoFactorOff_WhenItIsNotOn_Is204_AndChangesNoSession(bool enrolmentStarted)
    {
        var email = $"tf-plain-{Guid.NewGuid():N}@test.local";
        var accountId = await Factory.SeedAccountWithUserAsync(email, asAdmin: false);
        var userId = await UserIdAsync(accountId, email);
        var session = await Factory.LoginAsync(email);
        if (enrolmentStarted) await StartEnrolmentAsync(accountId, userId);
        var client = Factory.CreateAuthedClient(session.AccessToken);
        var grant = await GrantOf(await StepUpAsync(client, TestHarness.Password));
        var refreshRows = await Factory.WithTenantScopeAsync(accountId, db => db.RefreshTokens.CountAsync(t => t.UserId == userId));

        var response = await SendWithGrantAsync(client, HttpMethod.Delete, TwoFactorPath, grant!);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Empty(await TwoFactorRowsAsync(accountId, userId));
        Assert.Empty(await AuditRowsAsync(accountId, userId, AuditActions.UserTwoFactorDisabled));
        Assert.Equal(refreshRows, await Factory.WithTenantScopeAsync(accountId, db => db.RefreshTokens.CountAsync(t => t.UserId == userId)));
        Assert.Equal(HttpStatusCode.OK, (await GetMeAsync(session.AccessToken)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await RefreshAsync(accountId, session.RefreshToken)).StatusCode);
    }

    // #1281 G6.4, #1443: an Owner with no passkey cannot turn two-factor off
    // (whether the app is enrolled or not). The refusal comes before the grant
    // is spent and changes nothing; the Owner replaces a lost authenticator
    // instead (decision 11).
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task AnOwner_CannotTurnTheirOwnTwoFactorOff(bool appEnrolled)
    {
        Guid accountId;
        Guid userId;
        HttpClient client;
        string grant;
        if (appEnrolled)
        {
            var (email, factor) = await SeedEnrolledAsync();
            accountId = factor.AccountId;
            userId = factor.UserId;
            client = Factory.CreateAuthedClient((await Factory.LoginAsync(email)).AccessToken);
            grant = (await GrantOf(await StepUpAsync(client, TestHarness.Password, factor.RecoveryCodes[0])))!;
        }
        else
        {
            var email = $"tf-owner-plain-{Guid.NewGuid():N}@test.local";
            accountId = await Factory.SeedAccountWithUserAsync(email);
            userId = await UserIdAsync(accountId, email);
            client = Factory.CreateAuthedClient((await Factory.LoginAsync(email)).AccessToken);
            grant = (await GrantOf(await StepUpAsync(client, TestHarness.Password)))!;
        }

        var response = await SendWithGrantAsync(client, HttpMethod.Delete, TwoFactorPath, grant);

        Assert.Equal((HttpStatusCode.Forbidden, EnrolmentErrorCodes.OwnerCannotTurnOff), (response.StatusCode, (await ProblemOf(response)).Title));
        Assert.Equal(appEnrolled, (await FactorStateAsync(accountId, userId)).Enabled);
        Assert.Empty(await AuditRowsAsync(accountId, userId, AuditActions.UserTwoFactorDisabled));
        Assert.True((await ValidateGrantAsync(accountId, userId, grant)).IsSuccess, "the refusal spent the grant");
    }

    // With TwoFactor:RequireForOwners off, an Owner turns two-factor off like
    // a Manager (the maintainer, 2026-11-08: "Yes, follows the setting (Recommended)").
    [Fact]
    public async Task WithTheRequirementOff_AnOwner_TurnsTheirOwnTwoFactorOff()
    {
        var (email, factor) = await SeedEnrolledAsync();
        var other = await Factory.LoginAsync(email);
        var epoch = (await FactorStateAsync(factor.AccountId, factor.UserId)).Epoch;
        using var host = Factory.WithWebHostBuilder(builder => builder.UseSetting("TwoFactor:RequireForOwners", "false"));
        var client = host.CreateClient(TestHarness.Cookieless(Factory));
        client.DefaultRequestHeaders.Authorization = new("Bearer", (await Factory.LoginAsync(email)).AccessToken);
        var grant = await GrantOf(await StepUpAsync(client, TestHarness.Password, factor.RecoveryCodes[0]));

        var response = await SendWithGrantAsync(client, HttpMethod.Delete, TwoFactorPath, grant!);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Empty(await TwoFactorRowsAsync(factor.AccountId, factor.UserId));
        Assert.Single(await AuditRowsAsync(factor.AccountId, factor.UserId, AuditActions.UserTwoFactorDisabled));
        Assert.True((await FactorStateAsync(factor.AccountId, factor.UserId)).Epoch > epoch, "the epoch did not move");
        Assert.Equal(HttpStatusCode.Unauthorized, (await GetMeAsync(other.AccessToken)).StatusCode);
    }

    // The turn-off spends its grant before it takes the user-row lock; a
    // change that lands in between leaves the asking session stale.
    private async Task AssertStaleTurnOffRefusedAsync(HttpResponseMessage response, EnrolledFactor factor)
    {
        Assert.True(Factory.BeforeCommand.Fired, "the concurrent change never ran");
        Assert.True((await FactorStateAsync(factor.AccountId, factor.UserId)).Enabled, "the factor was cleared");
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal("Auth.CredentialsSuperseded", (await ProblemOf(response)).Title);
        Assert.Equal(1 + factor.RecoveryCodes.Count, (await TwoFactorRowsAsync(factor.AccountId, factor.UserId)).Count);
        Assert.Empty(await AuditRowsAsync(factor.AccountId, factor.UserId, AuditActions.UserTwoFactorDisabled));
    }

    [Theory]
    [InlineData("Owner password reset")]
    [InlineData("disable")]
    public async Task TurningTwoFactorOff_AfterTheSessionWentStaleUnderTheRequest_IsRefused(string change)
    {
        var (accountId, ownerId, _) = await FarmWithOwnerAsync();
        var (email, factor) = await EnrolledManagerAsync(accountId);
        var client = Factory.CreateAuthedClient((await Factory.LoginAsync(email)).AccessToken);
        var grant = await GrantOf(await StepUpAsync(client, TestHarness.Password, factor.RecoveryCodes[0]));
        Factory.BeforeCommand.Arm("FOR NO KEY UPDATE", async () =>
        {
            using var scope = Factory.Services.CreateScope().ResolveTenantAndActor(accountId, ownerId);
            var identity = scope.ServiceProvider.GetRequiredService<IUserAdministrationService>();
            var done = change == "disable"
                ? await identity.DisableUserAsync(accountId, factor.UserId, ownerId, "test")
                : await identity.SetUserPasswordAsync(accountId, factor.UserId, NewPassword);
            Assert.True(done.IsSuccess, change);
        });

        var response = await SendWithGrantAsync(client, HttpMethod.Delete, TwoFactorPath, grant!);

        await AssertStaleTurnOffRefusedAsync(response, factor with { RecoveryCodes = factor.RecoveryCodes.Skip(1).ToList() });
    }

    // A password-only grant from before an enrolment must not remove the new
    // factor without its code.
    [Fact]
    public async Task TurningTwoFactorOff_WithAGrantFromBeforeAnEnrolment_IsRefused()
    {
        var email = $"tf-plain-{Guid.NewGuid():N}@test.local";
        await Factory.SeedAccountWithUserAsync(email, asAdmin: false);
        var client = Factory.CreateAuthedClient((await Factory.LoginAsync(email)).AccessToken);
        var grant = await GrantOf(await StepUpAsync(client, TestHarness.Password));
        EnrolledFactor? factor = null;
        Factory.BeforeCommand.Arm("FOR NO KEY UPDATE", async () => factor = await Factory.EnrolTwoFactorAsync(email));

        var response = await SendWithGrantAsync(client, HttpMethod.Delete, TwoFactorPath, grant!);

        Assert.NotNull(factor);
        await AssertStaleTurnOffRefusedAsync(response, factor);
    }
}
