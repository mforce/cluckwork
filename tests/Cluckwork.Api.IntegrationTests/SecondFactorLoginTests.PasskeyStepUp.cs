using System.Net;
using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Application.Common;
using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Infrastructure.Modules.Access.Identity;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Cluckwork.Api.IntegrationTests;

// #1443 (record 1282 decisions 9 and 12): step-up with a passkey, G9.1 to G9.3.
// A refused passkey answers 400 Auth.PasskeyRefused, charges nothing, mints
// nothing, and logs Auth.PasskeyFailed once.
public sealed partial class SecondFactorLoginTests
{
    private const string StepUpPasskeyOptionsPath = StepUpPath + "/passkey-options";

    // A user with no app and one passkey, signed in with the passkey, and that
    // session's client.
    private async Task<(PasskeyUser User, HttpClient Client, string Jwt)> SignedInPasskeyUserAsync(
        bool counts = false, bool asOwner = false)
    {
        var user = await PasskeyUserAsync(counts: counts, asOwner: asOwner);
        var jwt = (await TestHarness.ReadTokensAsync(await SignInWithPasskeyAsync(user.Key))).AccessToken;
        return (user, factory.CreateAuthedClient(jwt), jwt);
    }

    private static async Task<Ceremony> StartStepUpPasskeyAsync(HttpClient client) =>
        await CeremonyOf(await client.PostAsync(StepUpPasskeyOptionsPath, null));

    private static Task<HttpResponseMessage> StepUpWithPasskeyAsync(HttpClient client, Guid ceremony, string credentialJson) =>
        client.PostWithKeyAsync(StepUpPath, Guid.NewGuid().ToString(),
            new { passkey = new { ceremony, credential = Credential(credentialJson) } });

    private static async Task<HttpResponseMessage> StepUpWithKeyAsync(HttpClient client, SoftwareAuthenticator key)
    {
        var ceremony = await StartStepUpPasskeyAsync(client);
        return await StepUpWithPasskeyAsync(client, ceremony.Id, key.Assert(ceremony.Options));
    }

    // One refused passkey of each kind for a finish that takes a step-up
    // ceremony: a replay of a used ceremony and its assertion (the key reports
    // sign count 0, as a synced passkey does), another user's ceremony,
    // another user's passkey, and an assertion without user verification.
    private async Task<(Guid Ceremony, string CredentialJson, PasskeyUser? Other)> RefusedStepUpProofAsync(
        string kind, PasskeyUser user, HttpClient client)
    {
        switch (kind)
        {
            case "replay":
            {
                var used = await StartStepUpPasskeyAsync(client);
                var assertion = user.Key.Assert(used.Options);
                Assert.Equal(HttpStatusCode.OK, (await StepUpWithPasskeyAsync(client, used.Id, assertion)).StatusCode);
                return (used.Id, assertion, null);
            }
            case "foreignCeremony":
            {
                var (otherUser, other, _) = await SignedInPasskeyUserAsync();
                var theirs = await StartStepUpPasskeyAsync(other);
                return (theirs.Id, user.Key.Assert(theirs.Options), otherUser);
            }
            case "foreignPasskey":
            {
                var (other, _, _) = await SignedInPasskeyUserAsync();
                var mine = await StartStepUpPasskeyAsync(client);
                return (mine.Id, other.Key.Assert(mine.Options), other);
            }
            case "noUserVerification":
            {
                var mine = await StartStepUpPasskeyAsync(client);
                return (mine.Id, user.Key.Assert(mine.Options, uv: false), null);
            }
            default:
                throw new ArgumentOutOfRangeException(nameof(kind), kind, null);
        }
    }

    // Decision 3 & 9: the step-up options route issues a StepUp ceremony bound
    // to the caller, listing their passkeys in allowCredentials.
    [Fact]
    public async Task StepUpPasskeyOptions_IssuesAStepUpCeremony_BoundToTheCaller()
    {
        var (user, client, _) = await SignedInPasskeyUserAsync();

        var ceremony = await StartStepUpPasskeyAsync(client);

        Assert.Equal([user.Key.Id], ceremony.Options.GetProperty("allowCredentials").EnumerateArray()
            .Select(c => c.GetProperty("id").GetString()));
        var stored = await CeremoniesAsync(db => db.PasskeyCeremonies.AsNoTracking().SingleAsync(c => c.Id == ceremony.Id));
        Assert.Equal(CeremonyPurpose.StepUp, stored.Purpose);
        Assert.Equal(user.UserId, stored.UserId);
    }

    // Maintainer, 2026-11-30 ("Refuse in all three"): a caller with no passkey
    // (unenrolled or app-only) gets 400 Auth.PasskeyRefused from the options
    // route, storing no ceremony row and logging no event.
    [Fact]
    public async Task StepUpPasskeyOptions_RefusesACallerWithNoPasskey_AndStoresNothing()
    {
        var (_, _, plainUserId, plainClient, _) = await SignedInPlainAsync(asOwner: false);
        var (_, appFactor, appClient) = await SignedInEnrolledAsync();
        factory.Sink.Events.Clear();

        var plain = await plainClient.PostAsync(StepUpPasskeyOptionsPath, null);
        var appOnly = await appClient.PostAsync(StepUpPasskeyOptionsPath, null);

        Assert.Equal((HttpStatusCode.BadRequest, PasskeyErrorCodes.Refused), await TitleOf(plain));
        Assert.Equal((HttpStatusCode.BadRequest, PasskeyErrorCodes.Refused), await TitleOf(appOnly));
        Assert.Equal(0, await CeremoniesAsync(db => db.PasskeyCeremonies.CountAsync(c => c.UserId == plainUserId || c.UserId == appFactor.UserId)));
        Assert.Empty(factory.EventsFor(SecurityEvents.PasskeyFailed));
    }

    // Maintainer, 2026-11-30 ("Refuse in all three"): a user with no passkey
    // (unenrolled or app-only) who sends a passkey at step-up gets 400
    // Auth.PasskeyRefused, spends the ceremony, charges nothing and logs once.
    [Fact]
    public async Task AUserWithNoPasskey_IsRefusedAtStepUp_WhenSendingAPasskey()
    {
        var (plainEmail, plainAccountId, plainUserId, plainClient, _) = await SignedInPlainAsync(asOwner: false);
        var (appEmail, appFactor, appClient) = await SignedInEnrolledAsync();
        var assertion = await UnboundPasskeyAssertionAsync();

        foreach (var (email, accountId, userId, client) in new[]
                 {
                     (plainEmail, plainAccountId, plainUserId, plainClient),
                     (appEmail, appFactor.AccountId, appFactor.UserId, appClient),
                 })
        {
            var ceremonyId = await SeedStepUpCeremonyAsync(userId);
            var before = await CountersAsync(accountId, userId);
            factory.Sink.Events.Clear();

            var response = await StepUpWithPasskeyAsync(client, ceremonyId, assertion);

            await AssertPasskeyRefusedAsync(response, HttpStatusCode.BadRequest);
            Assert.Equal(before, await CountersAsync(accountId, userId));
            AssertPasskeyFailedIdentityFree(before: 0, email, userId, ceremonyId, assertion);
            Assert.Empty(factory.EventsFor(SecurityEvents.LoginFailed));
            Assert.False(await CeremonyExistsAsync(ceremonyId), "a refused finish kept the ceremony");
        }
    }

    private async Task<string> UnboundPasskeyAssertionAsync()
    {
        var key = new SoftwareAuthenticator();
        var unbound = await StartPasskeySignInAsync();
        return key.Assert(unbound.Options);
    }

    private async Task<Guid> SeedStepUpCeremonyAsync(Guid userId)
    {
        var id = Guid.NewGuid();
        await CeremoniesAsync(async db =>
        {
            db.PasskeyCeremonies.Add(new PasskeyCeremony
            {
                Id = id, Purpose = CeremonyPurpose.StepUp, UserId = userId,
                State = "state", ExpiresAt = factory.Clock.GetUtcNow().AddMinutes(5),
            });
            return await db.SaveChangesAsync();
        });
        return id;
    }

    // G9.1: a passkey alone mints the #308 grant, which passes ValidateAsync
    // once; the finish consumes the ceremony, clears AccessFailedCount and
    // records the passkey's new sign count.
    [Fact]
    public async Task APasskeyAlone_MintsAStepUpGrant_ThatPassesValidation()
    {
        var (user, client, _) = await SignedInPasskeyUserAsync(counts: true);
        await SetUserAsync(user.AccountId, user.UserId, u => u.AccessFailedCount = 2);
        var countBefore = await SignCountOfAsync(user.AccountId, user.UserId);

        var ceremony = await StartStepUpPasskeyAsync(client);
        var response = await StepUpWithPasskeyAsync(client, ceremony.Id, user.Key.Assert(ceremony.Options));
        var grant = await GrantOf(response);

        Assert.NotNull(grant);
        Assert.False(await CeremonyExistsAsync(ceremony.Id), "the finish kept the ceremony");
        Assert.Equal(0, (await CountersAsync(user.AccountId, user.UserId)).AccessFailed);
        var countAfter = await SignCountOfAsync(user.AccountId, user.UserId);
        Assert.True(countAfter > countBefore, "RecordUseAsync did not save the new sign count");
        Assert.True((await ValidateGrantAsync(user.AccountId, user.UserId, grant!)).IsSuccess);
        Assert.True((await ValidateGrantAsync(user.AccountId, user.UserId, grant!)).IsFailure, "the grant was not single-use");
    }

    // Extra secrets beyond the caller's email/id and the signed credential's id
    // (which AssertPasskeyFailedIdentityFree parses from the assertion itself).
    private static string[] ForeignSecretsOf(string kind, PasskeyUser user, PasskeyUser? other) =>
        other is null ? [] : kind == "foreignPasskey"
            ? [other.Email, other.UserId.ToString(), other.UserId.ToString("N"), user.Key.Id]
            : [other.Email, other.UserId.ToString(), other.UserId.ToString("N"), other.Key.Id];

    // G9.1: each kind of refused passkey answers the one 400 body, mints no
    // grant, charges nothing, consumes the ceremony and logs one PasskeyFailed.
    [Theory]
    [InlineData("replay")]
    [InlineData("foreignCeremony")]
    [InlineData("foreignPasskey")]
    [InlineData("noUserVerification")]
    public async Task ARefusedStepUpPasskey_AnswersOneBody_ChargesNothing_AndLogsOneEvent(string kind)
    {
        var (user, client, _) = await SignedInPasskeyUserAsync();
        var (ceremony, credential, other) = await RefusedStepUpProofAsync(kind, user, client);
        var before = await CountersAsync(user.AccountId, user.UserId);
        factory.Sink.Events.Clear();

        var response = await StepUpWithPasskeyAsync(client, ceremony, credential);

        await AssertPasskeyRefusedAsync(response, HttpStatusCode.BadRequest);
        Assert.Equal(before, await CountersAsync(user.AccountId, user.UserId));
        AssertPasskeyFailedIdentityFree(before: 0, user.Email, user.UserId, ceremony, credential, ForeignSecretsOf(kind, user, other));
        Assert.Empty(factory.EventsFor(SecurityEvents.LoginFailed));
        Assert.False(await CeremonyExistsAsync(ceremony), "a refused finish kept the ceremony");
    }

    // G9.1: the caller's own SecondStep ceremony is refused at step-up and spent.
    [Fact]
    public async Task ASecondStepCeremony_IsRefusedAtStepUp_AndSpent()
    {
        var (user, client, _) = await SignedInPasskeyUserAsync();
        var pending = await factory.PasswordStepAsync(user.Email);
        var secondStep = await StartSecondStepAsync(pending.Challenge);
        var assertion = user.Key.Assert(secondStep.Options);
        var before = await CountersAsync(user.AccountId, user.UserId);
        factory.Sink.Events.Clear();

        var response = await StepUpWithPasskeyAsync(client, secondStep.Id, assertion);

        await AssertPasskeyRefusedAsync(response, HttpStatusCode.BadRequest);
        Assert.Equal(before, await CountersAsync(user.AccountId, user.UserId));
        AssertPasskeyFailedIdentityFree(before: 0, user.Email, user.UserId, secondStep.Id, assertion);
        Assert.False(await CeremonyExistsAsync(secondStep.Id), "a refused finish kept the ceremony");
    }

    // Record 1282 decision 8: a locked-out user is refused a passkey step-up,
    // gets no grant, spends the ceremony, charges nothing and logs one event.
    [Fact]
    public async Task ALockedPasskeyUser_IsRefusedAtStepUp_AndChargesNothing()
    {
        var (user, client, _) = await SignedInPasskeyUserAsync();
        await SetUserAsync(user.AccountId, user.UserId, u => u.LockoutEnd = factory.Clock.GetUtcNow().AddMinutes(15));
        var ceremony = await StartStepUpPasskeyAsync(client);
        var assertion = user.Key.Assert(ceremony.Options);
        var before = await CountersAsync(user.AccountId, user.UserId);
        factory.Sink.Events.Clear();

        var response = await StepUpWithPasskeyAsync(client, ceremony.Id, assertion);

        await AssertPasskeyRefusedAsync(response, HttpStatusCode.BadRequest);
        Assert.Equal(before, await CountersAsync(user.AccountId, user.UserId));
        AssertPasskeyFailedIdentityFree(before: 0, user.Email, user.UserId, ceremony.Id, assertion);
        Assert.Empty(factory.EventsFor(SecurityEvents.LoginFailed));
        Assert.False(await CeremonyExistsAsync(ceremony.Id), "a refused finish kept the ceremony");
    }

    // G9.1: an unbound sign-in ceremony is refused at step-up and spent.
    [Fact]
    public async Task AnUnboundSignInCeremony_IsRefusedAtStepUp_AndSpent()
    {
        var (user, client, _) = await SignedInPasskeyUserAsync();
        var unbound = await StartPasskeySignInAsync();
        var assertion = user.Key.Assert(unbound.Options);
        var before = await CountersAsync(user.AccountId, user.UserId);
        factory.Sink.Events.Clear();

        var response = await StepUpWithPasskeyAsync(client, unbound.Id, assertion);

        await AssertPasskeyRefusedAsync(response, HttpStatusCode.BadRequest);
        Assert.Equal(before, await CountersAsync(user.AccountId, user.UserId));
        AssertPasskeyFailedIdentityFree(before: 0, user.Email, user.UserId, unbound.Id, assertion);
        Assert.False(await CeremonyExistsAsync(unbound.Id), "a refused finish kept the ceremony");
    }

    // G9.2: the password alone mints nothing for a user with a passkey; the
    // answer asks for the second factor and charges nothing.
    [Fact]
    public async Task APasskeyUsersPasswordAlone_IsSecondFactorRequired_AndChargesNothing()
    {
        var (user, client, _) = await SignedInPasskeyUserAsync();
        var before = await CountersAsync(user.AccountId, user.UserId);

        var response = await StepUpAsync(client, TestHarness.Password);

        Assert.Equal((HttpStatusCode.BadRequest, SecondFactorErrorCodes.Required), await TitleOf(response));
        Assert.Equal(before, await CountersAsync(user.AccountId, user.UserId));
    }

    // A passkey-only user has no authenticator app, so a password with a code
    // of any format answers 400 Auth.SecondFactorRequired and charges nothing.
    [Theory]
    [InlineData("123456")]
    [InlineData("12345")]
    public async Task APasskeyOnlyUsersPasswordAndCode_IsSecondFactorRequired_AndChargesNothing(string code)
    {
        var (user, client, _) = await SignedInPasskeyUserAsync();
        var before = await CountersAsync(user.AccountId, user.UserId);

        var response = await StepUpAsync(client, TestHarness.Password, code);

        Assert.Equal((HttpStatusCode.BadRequest, SecondFactorErrorCodes.Required), await TitleOf(response));
        Assert.Equal(before, await CountersAsync(user.AccountId, user.UserId));
    }

    // A user with the app and a passkey steps up with either.
    [Fact]
    public async Task AUserWithTheAppAndAPasskey_StepsUpWithEither()
    {
        var user = await AppAndPasskeyUserAsync();
        var client = factory.CreateAuthedClient((await factory.LoginAsync(user.Email)).AccessToken);

        var byPasskey = await GrantOf(await StepUpWithKeyAsync(client, user.Key));
        factory.Clock.Advance(TimeSpan.FromSeconds(30));
        var byCode = await GrantOf(await StepUpAsync(client, TestHarness.Password, await factory.NextTotpCodeAsync(user.Email)));

        Assert.NotNull(byPasskey);
        Assert.NotNull(byCode);
    }

    // The route refuses a body that is not one proof before the module runs,
    // so the ceremony stays for the sweep.
    [Theory]
    [InlineData("passwordAndPasskey")]
    [InlineData("codeAndPasskey")]
    [InlineData("neither")]
    [InlineData("noCredential")]
    public async Task AStepUpBodyThatIsNotOneProof_Is400_AndKeepsTheCeremony(string shape)
    {
        var (user, client, _) = await SignedInPasskeyUserAsync();
        var ceremony = await StartStepUpPasskeyAsync(client);
        var passkey = new { ceremony = ceremony.Id, credential = Credential(user.Key.Assert(ceremony.Options)) };
        object body = shape switch
        {
            "passwordAndPasskey" => new { password = TestHarness.Password, passkey },
            "codeAndPasskey" => new { code = "123456", passkey },
            "neither" => new { },
            "noCredential" => new { passkey = new { ceremony = ceremony.Id } },
            _ => throw new ArgumentOutOfRangeException(nameof(shape), shape, null),
        };

        var response = await client.PostWithKeyAsync(StepUpPath, Guid.NewGuid().ToString(), body);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.True(await CeremonyExistsAsync(ceremony.Id), "a refused body consumed the ceremony");
    }

    // An empty or whitespace-only password or code beside a passkey counts as absent and mints a grant.
    [Theory]
    [InlineData("emptyPassword")]
    [InlineData("whitespacePassword")]
    [InlineData("emptyCode")]
    [InlineData("whitespaceCode")]
    public async Task AStepUpPasskeyWithAnEmptyPasswordOrCode_MintsAGrant(string shape)
    {
        var (user, client, _) = await SignedInPasskeyUserAsync();
        var ceremony = await StartStepUpPasskeyAsync(client);
        var passkey = new { ceremony = ceremony.Id, credential = Credential(user.Key.Assert(ceremony.Options)) };
        object body = shape switch
        {
            "emptyPassword" => new { password = "", passkey },
            "whitespacePassword" => new { password = "   ", passkey },
            "emptyCode" => new { code = "", passkey },
            "whitespaceCode" => new { code = "   ", passkey },
            _ => throw new ArgumentOutOfRangeException(nameof(shape), shape, null),
        };

        var response = await client.PostWithKeyAsync(StepUpPath, Guid.NewGuid().ToString(), body);

        Assert.NotNull(await GrantOf(response));
        Assert.False(await CeremonyExistsAsync(ceremony.Id));
    }

    // A direct caller sending a non-blank password or code beside a passkey is
    // refused; a blank one counts as absent, matching the HTTP validator.
    [Theory]
    [InlineData("password", "")]
    [InlineData("password", "   ")]
    [InlineData("code", "")]
    [InlineData("code", "   ")]
    public async Task IssueAsync_WithBlankPasswordOrCodeBesidePasskey_MintsGrant(string field, string value)
    {
        var (user, client, _) = await SignedInPasskeyUserAsync();
        var ceremony = await StartStepUpPasskeyAsync(client);
        var passkey = new SecondFactorInput.Passkey(ceremony.Id, user.Key.Assert(ceremony.Options), "localhost");

        using var scope = factory.Services.CreateScope();
        scope.ResolveTenantAndActor(user.AccountId, user.UserId, user.Email);
        var stepUp = scope.ServiceProvider.GetRequiredService<Cluckwork.Application.Modules.Access.Users.IStepUpGrantService>();

        var result = await stepUp.IssueAsync(
            user.AccountId, user.UserId,
            currentPassword: field == "password" ? value : null,
            code: field == "code" ? value : null,
            passkey);

        Assert.True(result.IsSuccess);
        Assert.False(await CeremonyExistsAsync(ceremony.Id));
    }

    [Theory]
    [InlineData("password")]
    [InlineData("code")]
    public async Task IssueAsync_WithNonBlankPasswordOrCodeBesidePasskey_Throws(string field)
    {
        var (user, client, _) = await SignedInPasskeyUserAsync();
        var ceremony = await StartStepUpPasskeyAsync(client);
        var passkey = new SecondFactorInput.Passkey(ceremony.Id, user.Key.Assert(ceremony.Options), "localhost");

        using var scope = factory.Services.CreateScope();
        scope.ResolveTenantAndActor(user.AccountId, user.UserId, user.Email);
        var stepUp = scope.ServiceProvider.GetRequiredService<Cluckwork.Application.Modules.Access.Users.IStepUpGrantService>();

        await Assert.ThrowsAsync<ArgumentException>(() => stepUp.IssueAsync(
            user.AccountId, user.UserId,
            currentPassword: field == "password" ? TestHarness.Password : null,
            code: field == "code" ? "123456" : null,
            passkey));
        Assert.True(await CeremonyExistsAsync(ceremony.Id));
    }

    // G9.1: even if a ceremony row's Identity state were unbound, ConsumeAsync's
    // own user check still refuses a StepUp ceremony owned by another user.
    [Fact]
    public async Task AStepUpCeremonyBoundToAnotherUser_WithAnUnboundState_IsRefused()
    {
        var (user, client, _) = await SignedInPasskeyUserAsync();
        var (other, _, _) = await SignedInPasskeyUserAsync();
        var unbound = await StartPasskeySignInAsync();
        var foreignRowId = Guid.NewGuid();
        await CeremoniesAsync(async db =>
        {
            var source = await db.PasskeyCeremonies.AsNoTracking().SingleAsync(c => c.Id == unbound.Id);
            db.PasskeyCeremonies.Add(new PasskeyCeremony
            {
                Id = foreignRowId, Purpose = CeremonyPurpose.StepUp, UserId = other.UserId,
                State = source.State, ExpiresAt = source.ExpiresAt,
            });
            return await db.SaveChangesAsync();
        });
        var assertion = user.Key.Assert(unbound.Options);
        factory.Sink.Events.Clear();

        var response = await StepUpWithPasskeyAsync(client, foreignRowId, assertion);

        await AssertPasskeyRefusedAsync(response, HttpStatusCode.BadRequest);
        AssertPasskeyFailedIdentityFree(before: 0, user.Email, user.UserId, foreignRowId, assertion,
            other.Email, other.UserId.ToString(), other.UserId.ToString("N"), other.Key.Id);
        Assert.False(await CeremonyExistsAsync(foreignRowId), "a refused finish kept the ceremony");
    }

    // A lost commit acknowledgement on an accepted passkey step-up hands out no
    // grant (503 Auth.StepUpRetry), keeps the committed spend, and logs no
    // Auth.PasskeyFailed.
    [Fact]
    public async Task ACommitFailure_AtPasskeyStepUp_Is503StepUpRetry_WithNoGrant_AndNoPasskeyFailedEvent()
    {
        var (user, client, _) = await SignedInPasskeyUserAsync(counts: true);
        var countBefore = await SignCountOfAsync(user.AccountId, user.UserId);
        var ceremony = await StartStepUpPasskeyAsync(client);
        var assertion = user.Key.Assert(ceremony.Options);
        factory.Sink.Events.Clear();
        factory.CommitFault.ArmOnce();

        var response = await StepUpWithPasskeyAsync(client, ceremony.Id, assertion);

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        var body = await TestHarness.ReadProblemAsync(response);
        Assert.Equal(StepUpErrorCodes.Retry, body.GetProperty("title").GetString());
        Assert.False(body.TryGetProperty("token", out _), "a failed commit handed out a step-up grant");
        Assert.Equal("30", response.Headers.GetValues("Retry-After").Single());
        Assert.Equal(1, factory.CommitFault.Commits);
        Assert.False(await CeremonyExistsAsync(ceremony.Id), "the commit that landed did not spend the ceremony");
        Assert.True(await SignCountOfAsync(user.AccountId, user.UserId) > countBefore, "the commit that landed did not save the new sign count");
        Assert.Empty(factory.EventsFor(SecurityEvents.PasskeyFailed));
    }

    // G9.3: consent approves with a passkey grant, spends it, and refuses a
    // password-only step-up request for a passkey user.
    [Fact]
    public async Task Consent_ApprovesWithAPasskeyGrant_AndAPasskeyUsersPasswordGetsNone()
    {
        var (user, client, jwt) = await SignedInPasskeyUserAsync();
        var grant = await GrantOf(await StepUpWithKeyAsync(client, user.Key));
        Assert.NotNull(grant);

        var app = await ConnectedAppToken.IssueAsync(factory, jwt, grant: grant);
        var passwordOnly = await StepUpAsync(client, TestHarness.Password);

        Assert.False(string.IsNullOrEmpty(app));
        Assert.Equal(HttpStatusCode.OK, await AppProbeAsync(app));
        Assert.True((await ValidateGrantAsync(user.AccountId, user.UserId, grant!)).IsFailure, "consent did not spend the passkey grant");
        Assert.Equal((HttpStatusCode.BadRequest, SecondFactorErrorCodes.Required), await TitleOf(passwordOnly));
    }

    // Maintainer, 2026-11-30: a wrong password at step-up logs LoginFailed only
    // and no Auth.PasskeyFailed.
    [Fact]
    public async Task AWrongPasswordAtStepUp_LogsLoginFailedOnly_AndNoPasskeyEvent()
    {
        var (user, client, _) = await SignedInPasskeyUserAsync();
        factory.Sink.Events.Clear();

        var response = await StepUpAsync(client, WrongPassword);

        Assert.Equal((HttpStatusCode.BadRequest, "Users.CurrentPasswordIncorrect"), await TitleOf(response));
        AssertIdentityFree(SecurityEvents.LoginFailed, before: 0, allowAccountId: true,
            user.Email, user.UserId.ToString(), user.UserId.ToString("N"));
        Assert.Empty(factory.EventsFor(SecurityEvents.PasskeyFailed));
    }

    // VerifyAsync itself logs nothing for a refused passkey (neither on a
    // missing ceremony nor after AssertAsync refuses an assertion); only the
    // finish that asked does.
    [Fact]
    public async Task VerifyAsync_LogsNoEvent_ForARefusedPasskey()
    {
        var (user, client, _) = await SignedInPasskeyUserAsync();
        var ceremony = await StartStepUpPasskeyAsync(client);
        var assertion = user.Key.Assert(ceremony.Options, uv: false);
        factory.Sink.Events.Clear();

        using var scope = factory.Services.CreateScope();
        scope.ResolveTenantAndActor(user.AccountId, user.UserId, user.Email);
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var row = await db.Users.IgnoreQueryFilters().AsNoTracking().SingleAsync(u => u.Id == user.UserId);
        var binding = new ProofBinding(row.CredentialEpoch, ProofBinding.HashStamp(row.SecurityStamp), SignIns: null);
        var twoFactor = scope.ServiceProvider.GetRequiredService<ITwoFactorCredentials>();
        var passkeys = scope.ServiceProvider.GetRequiredService<IPasskeyCredentials>();

        var refusedNull = await TestHarness.InTransactionAsync(db, ct => twoFactor.VerifyAsync(user.AccountId, user.UserId,
            new FactorProof.Passkey(Ceremony: null, "{}", ExpectedCredentialId: null, "localhost"), binding, ct));
        var refusedAssertion = await TestHarness.InTransactionAsync(db, async ct =>
        {
            var consumed = await passkeys.ConsumeAsync(ceremony.Id, CeremonyPurpose.StepUp, user.UserId, ct);
            Assert.NotNull(consumed);
            return await twoFactor.VerifyAsync(user.AccountId, user.UserId,
                new FactorProof.Passkey(consumed, assertion, ExpectedCredentialId: null, "localhost"), binding, ct);
        });

        Assert.IsType<FactorOutcome.Rejected>(refusedNull);
        Assert.IsType<FactorOutcome.Rejected>(refusedAssertion);
        Assert.Empty(factory.EventsFor(SecurityEvents.PasskeyFailed));
    }
}
