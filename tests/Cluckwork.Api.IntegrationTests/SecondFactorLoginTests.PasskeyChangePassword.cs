using System.Net;
using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Application.Common;
using Cluckwork.Application.Modules.Access.Contracts;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Cluckwork.Api.IntegrationTests;

// #1443 (record 1282 decisions 9 and 12): change-password with a passkey, G9.2
// and the 2026-11-30 event rule (Auth.PasskeyFailed when the passkey step
// refused the proof).
public sealed partial class SecondFactorLoginTests
{
    private static Task<HttpResponseMessage> ChangePasswordWithPasskeyAsync(
        HttpClient client, string currentPassword, string newPassword, Guid ceremony, string credentialJson) =>
        client.PostWithKeyAsync(ChangePasswordPath, Guid.NewGuid().ToString(), new
        {
            currentPassword,
            newPassword,
            passkey = new { ceremony, credential = Credential(credentialJson) },
        });

    private static async Task<HttpResponseMessage> ChangePasswordWithKeyAsync(
        HttpClient client, string currentPassword, string newPassword, SoftwareAuthenticator key)
    {
        var ceremony = await StartStepUpPasskeyAsync(client);
        return await ChangePasswordWithPasskeyAsync(client, currentPassword, newPassword, ceremony.Id, key.Assert(ceremony.Options));
    }

    // G9.2: a user with a passkey and no app changes the password with the
    // current password and a StepUp passkey ceremony.
    [Fact]
    public async Task APasskeyUser_ChangesPassword_WithCurrentPasswordAndPasskey()
    {
        var (user, client, _) = await SignedInPasskeyUserAsync(counts: true);
        var otherTokens = await TestHarness.ReadTokensAsync(await SignInWithPasskeyAsync(user.Key));
        await SetUserAsync(user.AccountId, user.UserId, u => u.AccessFailedCount = 2);
        var epochBefore = await factory.WithTenantScopeAsync(user.AccountId, db => db.Users.AsNoTracking()
            .Where(u => u.Id == user.UserId).Select(u => u.CredentialEpoch).SingleAsync());
        var countBefore = await SignCountOfAsync(user.AccountId, user.UserId);
        var ceremony = await StartStepUpPasskeyAsync(client);

        var response = await ChangePasswordWithPasskeyAsync(
            client, TestHarness.Password, NewPassword, ceremony.Id, user.Key.Assert(ceremony.Options));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.False(string.IsNullOrEmpty((await TestHarness.ReadTokensAsync(response)).AccessToken));
        Assert.False(await CeremonyExistsAsync(ceremony.Id), "the finish kept the ceremony");
        Assert.Equal(0, (await CountersAsync(user.AccountId, user.UserId)).AccessFailed);
        var epochAfter = await factory.WithTenantScopeAsync(user.AccountId, db => db.Users.AsNoTracking()
            .Where(u => u.Id == user.UserId).Select(u => u.CredentialEpoch).SingleAsync());
        Assert.Equal(epochBefore + 1, epochAfter);
        var countAfter = await SignCountOfAsync(user.AccountId, user.UserId);
        Assert.True(countAfter > countBefore, "RecordUseAsync did not save the new sign count");
        Assert.Equal(HttpStatusCode.Unauthorized, (await Anonymous()
            .PostRefreshAsync(otherTokens.RefreshToken, expectedAccount: user.AccountId.ToString())).StatusCode);
        Assert.True(await PasswordSignsInAsync(user.Email, NewPassword));
        Assert.False(await PasswordSignsInAsync(user.Email, TestHarness.Password));
    }

    // G9.2: the password alone answers 400 Auth.SecondFactorRequired and
    // charges nothing for a user with a passkey.
    [Fact]
    public async Task APasskeyUsersPasswordAlone_AtChangePassword_IsSecondFactorRequired_AndChargesNothing()
    {
        var (user, client, _) = await SignedInPasskeyUserAsync();
        var before = await CountersAsync(user.AccountId, user.UserId);

        var response = await ChangePasswordAsync(client, TestHarness.Password, NewPassword, code: null);

        Assert.Equal((HttpStatusCode.BadRequest, SecondFactorErrorCodes.Required), await TitleOf(response));
        Assert.Equal(before, await CountersAsync(user.AccountId, user.UserId));
        Assert.True(await PasswordSignsInAsync(user.Email, TestHarness.Password));
        Assert.False(await PasswordSignsInAsync(user.Email, NewPassword));
    }

    // A passkey-only user has no authenticator app, so current password plus a
    // code of any format answers 400 Auth.SecondFactorRequired and charges nothing.
    [Theory]
    [InlineData("123456")]
    [InlineData("12345")]
    public async Task APasskeyOnlyUsersPasswordAndCode_AtChangePassword_IsSecondFactorRequired_AndChargesNothing(string code)
    {
        var (user, client, _) = await SignedInPasskeyUserAsync();
        var before = await CountersAsync(user.AccountId, user.UserId);

        var response = await ChangePasswordAsync(client, TestHarness.Password, NewPassword, code);

        Assert.Equal((HttpStatusCode.BadRequest, SecondFactorErrorCodes.Required), await TitleOf(response));
        Assert.Equal(before, await CountersAsync(user.AccountId, user.UserId));
    }

    // A user with the app and a passkey changes the password with either.
    [Fact]
    public async Task AUserWithTheAppAndAPasskey_ChangesPasswordWithEither()
    {
        var user = await AppAndPasskeyUserAsync();
        var firstClient = factory.CreateAuthedClient((await factory.LoginAsync(user.Email)).AccessToken);

        var byPasskey = await ChangePasswordWithKeyAsync(firstClient, TestHarness.Password, NewPassword, user.Key);
        Assert.Equal(HttpStatusCode.OK, byPasskey.StatusCode);

        var secondClient = factory.CreateAuthedClient((await TestHarness.ReadTokensAsync(byPasskey)).AccessToken);
        factory.Clock.Advance(TimeSpan.FromSeconds(30));
        var byCode = await ChangePasswordAsync(secondClient, NewPassword, TestHarness.Password, await factory.NextTotpCodeAsync(user.Email));
        Assert.Equal(HttpStatusCode.OK, byCode.StatusCode);
    }

    // G9.2 and the 2026-11-30 event rule: each kind of refused passkey answers
    // the one 400 body, charges nothing, consumes the ceremony, leaves the
    // password unchanged, and logs exactly one Auth.PasskeyFailed.
    [Theory]
    [InlineData("replay")]
    [InlineData("foreignCeremony")]
    [InlineData("foreignPasskey")]
    [InlineData("noUserVerification")]
    public async Task ARefusedChangePasswordPasskey_AnswersOneBody_ChargesNothing_AndLogsOneEvent(string kind)
    {
        var (user, client, _) = await SignedInPasskeyUserAsync();
        var (ceremony, credential, other) = await RefusedStepUpProofAsync(kind, user, client);
        var before = await CountersAsync(user.AccountId, user.UserId);
        factory.Sink.Events.Clear();

        var response = await ChangePasswordWithPasskeyAsync(client, TestHarness.Password, NewPassword, ceremony, credential);

        await AssertPasskeyRefusedAsync(response, HttpStatusCode.BadRequest);
        Assert.Equal(before, await CountersAsync(user.AccountId, user.UserId));
        AssertPasskeyFailedIdentityFree(before: 0, user.Email, user.UserId, ceremony, credential, ForeignSecretsOf(kind, user, other));
        Assert.Empty(factory.EventsFor(SecurityEvents.LoginFailed));
        Assert.False(await CeremonyExistsAsync(ceremony), "a refused finish kept the ceremony");
        Assert.True(await PasswordSignsInAsync(user.Email, TestHarness.Password));
        Assert.False(await PasswordSignsInAsync(user.Email, NewPassword));
    }

    // Maintainer, 2026-11-30: a wrong current password with a valid passkey
    // returns before the passkey proof runs, logs LoginFailed once, logs no
    // Auth.PasskeyFailed, and keeps the ceremony.
    [Fact]
    public async Task AWrongCurrentPassword_WithAValidPasskey_LogsLoginFailedOnly_AndKeepsTheCeremony()
    {
        var (user, client, _) = await SignedInPasskeyUserAsync();
        var ceremony = await StartStepUpPasskeyAsync(client);
        var assertion = user.Key.Assert(ceremony.Options);
        factory.Sink.Events.Clear();

        var response = await ChangePasswordWithPasskeyAsync(client, WrongPassword, NewPassword, ceremony.Id, assertion);

        Assert.Equal((HttpStatusCode.BadRequest, "Users.CurrentPasswordIncorrect"), await TitleOf(response));
        Assert.Single(factory.EventsFor(SecurityEvents.LoginFailed));
        Assert.Empty(factory.EventsFor(SecurityEvents.PasskeyFailed));
        Assert.True(await CeremonyExistsAsync(ceremony.Id), "a wrong current password consumed the ceremony");
    }

    // Maintainer, 2026-11-30: a weak new password with a valid passkey returns
    // before the passkey proof runs, logs neither event, and keeps the ceremony.
    [Fact]
    public async Task AWeakNewPassword_WithAValidPasskey_LogsNeitherEvent_AndKeepsTheCeremony()
    {
        var (user, client, _) = await SignedInPasskeyUserAsync();
        var ceremony = await StartStepUpPasskeyAsync(client);
        var assertion = user.Key.Assert(ceremony.Options);
        var before = await CountersAsync(user.AccountId, user.UserId);
        factory.Sink.Events.Clear();

        var response = await ChangePasswordWithPasskeyAsync(client, TestHarness.Password, WeakPassword(), ceremony.Id, assertion);

        Assert.Equal((HttpStatusCode.BadRequest, "Users.PasswordRejected"), await TitleOf(response));
        Assert.Equal(before, await CountersAsync(user.AccountId, user.UserId));
        Assert.Empty(factory.EventsFor(SecurityEvents.LoginFailed));
        Assert.Empty(factory.EventsFor(SecurityEvents.PasskeyFailed));
        Assert.True(await CeremonyExistsAsync(ceremony.Id), "a weak new password consumed the ceremony");
    }

    // Malformed bodies are refused before the module runs, keeping the ceremony
    // and logging no passkey event.
    [Theory]
    [InlineData("codeAndPasskey")]
    [InlineData("noCredential")]
    public async Task AChangePasswordBodyWithMalformedPasskey_Is400_AndKeepsTheCeremony(string shape)
    {
        var (user, client, _) = await SignedInPasskeyUserAsync();
        var ceremony = await StartStepUpPasskeyAsync(client);
        var passkey = new { ceremony = ceremony.Id, credential = Credential(user.Key.Assert(ceremony.Options)) };
        object body = shape switch
        {
            "codeAndPasskey" => new { currentPassword = TestHarness.Password, newPassword = NewPassword, code = "123456", passkey },
            "noCredential" => new { currentPassword = TestHarness.Password, newPassword = NewPassword, passkey = new { ceremony = ceremony.Id } },
            _ => throw new ArgumentOutOfRangeException(nameof(shape), shape, null),
        };
        factory.Sink.Events.Clear();

        var response = await client.PostWithKeyAsync(ChangePasswordPath, Guid.NewGuid().ToString(), body);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.True(await CeremonyExistsAsync(ceremony.Id), "a refused body consumed the ceremony");
        Assert.Empty(factory.EventsFor(SecurityEvents.PasskeyFailed));
    }

    // An empty or whitespace-only code beside a passkey counts as absent and changes the password.
    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public async Task AChangePasswordPasskeyWithAnEmptyCode_ChangesThePassword(string code)
    {
        var (user, client, _) = await SignedInPasskeyUserAsync();
        var ceremony = await StartStepUpPasskeyAsync(client);
        var passkey = new { ceremony = ceremony.Id, credential = Credential(user.Key.Assert(ceremony.Options)) };

        var response = await client.PostWithKeyAsync(ChangePasswordPath, Guid.NewGuid().ToString(),
            new { currentPassword = TestHarness.Password, newPassword = NewPassword, code, passkey });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.False(await CeremonyExistsAsync(ceremony.Id));
        Assert.True(await PasswordSignsInAsync(user.Email, NewPassword));
    }

    // Maintainer, 2026-11-30 ("Refuse in all three"): a user with no passkey
    // (unenrolled or app-only) who sends a passkey at change-password is
    // refused with 400 Auth.PasskeyRefused, spends the ceremony, logs one
    // identity-free event, charges nothing, leaves the password unchanged and
    // revokes no session.
    [Fact]
    public async Task AUserWithNoPasskey_IsRefusedAtChangePassword_WhenSendingAPasskey()
    {
        var (plainEmail, plainAccountId, plainUserId, plainClient, _) = await SignedInPlainAsync(asOwner: false);
        var plainOtherTokens = await factory.LoginAsync(plainEmail);
        var (appEmail, appFactor, appClient) = await SignedInEnrolledAsync();
        factory.Clock.Advance(TimeSpan.FromSeconds(30));
        var appOtherTokens = await factory.LoginAsync(appEmail);
        var key = new SoftwareAuthenticator();
        var unbound = await StartPasskeySignInAsync();
        var assertion = key.Assert(unbound.Options);

        foreach (var (email, accountId, userId, client, otherRefresh) in new[]
                 {
                     (plainEmail, plainAccountId, plainUserId, plainClient, plainOtherTokens.RefreshToken),
                     (appEmail, appFactor.AccountId, appFactor.UserId, appClient, appOtherTokens.RefreshToken),
                 })
        {
            var ceremonyId = await SeedStepUpCeremonyAsync(userId);
            var before = await CountersAsync(accountId, userId);
            factory.Sink.Events.Clear();

            var response = await ChangePasswordWithPasskeyAsync(client, TestHarness.Password, NewPassword, ceremonyId, assertion);

            await AssertPasskeyRefusedAsync(response, HttpStatusCode.BadRequest);
            Assert.Equal(before, await CountersAsync(accountId, userId));
            AssertPasskeyFailedIdentityFree(before: 0, email, userId, ceremonyId, assertion);
            Assert.Empty(factory.EventsFor(SecurityEvents.LoginFailed));
            Assert.False(await CeremonyExistsAsync(ceremonyId), "a refused finish kept the ceremony");
            Assert.Equal(HttpStatusCode.OK, (await Anonymous()
                .PostRefreshAsync(otherRefresh, expectedAccount: accountId.ToString())).StatusCode);
            Assert.True(await PasswordSignsInAsync(email, TestHarness.Password));
            Assert.False(await PasswordSignsInAsync(email, NewPassword));
        }
    }

    // An unenrolled user who sends a passkey with a wrong current password
    // runs the enrolled check order: 400 Users.CurrentPasswordIncorrect,
    // lockout charged by one, one Auth.LoginFailed, no Auth.PasskeyFailed,
    // ceremony kept, password unchanged.
    [Fact]
    public async Task AnUnenrolledUser_SendingAPasskeyWithAWrongPasswordAtChangePassword_ChargesAndLogsLoginFailed()
    {
        var (email, accountId, userId, client, _) = await SignedInPlainAsync(asOwner: false);
        var ceremonyId = await SeedStepUpCeremonyAsync(userId);
        var key = new SoftwareAuthenticator();
        var unbound = await StartPasskeySignInAsync();
        var assertion = key.Assert(unbound.Options);
        var before = await CountersAsync(accountId, userId);
        factory.Sink.Events.Clear();

        var response = await ChangePasswordWithPasskeyAsync(client, WrongPassword, NewPassword, ceremonyId, assertion);

        Assert.Equal((HttpStatusCode.BadRequest, "Users.CurrentPasswordIncorrect"), await TitleOf(response));
        Assert.Equal(before.AccessFailed + 1, (await CountersAsync(accountId, userId)).AccessFailed);
        Assert.Single(factory.EventsFor(SecurityEvents.LoginFailed));
        Assert.Empty(factory.EventsFor(SecurityEvents.PasskeyFailed));
        Assert.True(await CeremonyExistsAsync(ceremonyId), "a wrong current password consumed the ceremony");
        Assert.True(await PasswordSignsInAsync(email, TestHarness.Password));
        Assert.False(await PasswordSignsInAsync(email, NewPassword));
    }

    // A direct caller sending a blank code beside a passkey counts as absent;
    // a non-blank code beside a passkey throws without spending the ceremony.
    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public async Task ChangeOwnPasswordAsync_WithBlankCodeBesidePasskey_ChangesPassword(string code)
    {
        var (user, client, _) = await SignedInPasskeyUserAsync();
        var ceremony = await StartStepUpPasskeyAsync(client);
        var passkey = new SecondFactorInput.Passkey(ceremony.Id, user.Key.Assert(ceremony.Options), "localhost");

        using var scope = factory.Services.CreateScope();
        scope.ResolveTenantAndActor(user.AccountId, user.UserId, user.Email);
        var passwords = scope.ServiceProvider.GetRequiredService<Cluckwork.Application.Modules.Access.Users.IPasswordChangeService>();

        var result = await passwords.ChangeOwnPasswordAsync(
            user.AccountId, user.UserId, TestHarness.Password, NewPassword, code, passkey);

        Assert.True(result.IsSuccess);
        Assert.False(await CeremonyExistsAsync(ceremony.Id));
    }

    [Fact]
    public async Task ChangeOwnPasswordAsync_WithNonBlankCodeBesidePasskey_Throws()
    {
        var (user, client, _) = await SignedInPasskeyUserAsync();
        var ceremony = await StartStepUpPasskeyAsync(client);
        var passkey = new SecondFactorInput.Passkey(ceremony.Id, user.Key.Assert(ceremony.Options), "localhost");

        using var scope = factory.Services.CreateScope();
        scope.ResolveTenantAndActor(user.AccountId, user.UserId, user.Email);
        var passwords = scope.ServiceProvider.GetRequiredService<Cluckwork.Application.Modules.Access.Users.IPasswordChangeService>();

        await Assert.ThrowsAsync<ArgumentException>(() => passwords.ChangeOwnPasswordAsync(
            user.AccountId, user.UserId, TestHarness.Password, NewPassword, code: "123456", passkey));
        Assert.True(await CeremonyExistsAsync(ceremony.Id));
    }
}
