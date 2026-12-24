using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Text.Json;
using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Application.Common;
using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Access.Users;
using Cluckwork.Infrastructure.Modules.Access.Identity;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Serilog.Events;

namespace Cluckwork.Api.IntegrationTests;

// #1279: an enrolled user steps up with the password and a code (#1274
// decisions 5, 11, 12 and 14), guards G4.1 to G4.5 at /auth/step-up.
[Collection(SecondFactorCollection.Name)]
public sealed class SecondFactorStepUpTests(SecondFactorFactory factory) : SecondFactorTestScope(factory)
{
    [Fact]
    public async Task AnEnrolledUser_StepsUpWithThePasswordAndACode_AndGetsAPasswordGrantsShape()
    {
        var (_, factor, client) = await SignedInEnrolledAsync();
        var unenrolledEmail = $"tf-plain-{Guid.NewGuid():N}@test.local";
        await Factory.SeedAccountWithUserAsync(unenrolledEmail);
        var unenrolled = Factory.CreateAuthedClient((await Factory.LoginAsync(unenrolledEmail)).AccessToken);

        var withCode = await GrantOf(await StepUpAsync(client, TestHarness.Password, CodeAt(factor, 2)));
        var withPassword = await GrantOf(await StepUpAsync(unenrolled, TestHarness.Password));

        Assert.NotNull(withCode);
        Assert.NotNull(withPassword);
        static (string, string) Shape(string grant)
        {
            var jwt = new JwtSecurityTokenHandler().ReadJwtToken(grant);
            return (jwt.Audiences.Single(), string.Join(' ', jwt.Claims.Select(c => c.Type).Order(StringComparer.Ordinal)));
        }
        Assert.Equal(Shape(withPassword), Shape(withCode));
        Assert.Equal(0, (await CountersAsync(factor)).AccessFailed);
    }

    // G4.2
    [Fact]
    public async Task ThePasswordAlone_ForAnEnrolledUser_Is400SecondFactorRequired_AndChargesNothing()
    {
        var (_, factor, client) = await SignedInEnrolledAsync();
        var before = await CountersAsync(factor);

        var response = await StepUpAsync(client, TestHarness.Password);

        Assert.Equal((HttpStatusCode.BadRequest, SecondFactorErrorCodes.Required),
            (response.StatusCode, (await ProblemOf(response)).Title));
        Assert.Equal(before, await CountersAsync(factor));
    }

    [Fact]
    public async Task AWrongOrMalformedCode_AfterTheRightPassword_IsOne400Body_AndOnlyTheWrongOneIsCharged()
    {
        var (_, factor, client) = await SignedInEnrolledAsync();

        var malformed = await ProblemOf(await StepUpAsync(client, TestHarness.Password, "12345"));
        Assert.Equal(0, (await CountersAsync(factor)).AccessFailed);
        var wrong = await ProblemOf(await StepUpAsync(client, TestHarness.Password, WrongCode(factor)));

        Assert.Equal((HttpStatusCode.BadRequest, SecondFactorErrorCodes.Incorrect), (wrong.Status, wrong.Title));
        Assert.Equal(wrong, malformed);
        var counters = await CountersAsync(factor);
        Assert.Equal((1, 1), (counters.AccessFailed, counters.DailyFailures));
    }

    [Fact]
    public async Task AWrongPassword_WithTheRightCode_IsAWrongPassword_AndTheCodeIsNotChecked()
    {
        var (_, factor, client) = await SignedInEnrolledAsync();
        var code = CodeAt(factor, 2);

        var wrong = await ProblemOf(await StepUpAsync(client, WrongPassword, code));

        Assert.Equal((HttpStatusCode.BadRequest, "Users.CurrentPasswordIncorrect"), (wrong.Status, wrong.Title));
        Assert.NotNull(await GrantOf(await StepUpAsync(client, TestHarness.Password, code)));
    }

    // G4.1
    [Fact]
    public async Task FiveWrongCodes_WithTheRightPassword_LockTheAccount()
    {
        var (_, factor, client) = await SignedInEnrolledAsync();

        for (var i = 0; i < 4; i++)
            Assert.Equal(HttpStatusCode.BadRequest, (await StepUpAsync(client, TestHarness.Password, WrongCode(factor))).StatusCode);
        Assert.Null((await CountersAsync(factor)).LockoutEnd);
        await StepUpAsync(client, TestHarness.Password, WrongCode(factor));

        Assert.NotNull((await CountersAsync(factor)).LockoutEnd);
        var locked = await ProblemOf(await StepUpAsync(client, TestHarness.Password, CodeAt(factor, 2)));
        Assert.Equal((HttpStatusCode.BadRequest, "Users.CurrentPasswordIncorrect"), (locked.Status, locked.Title));
    }

    [Fact]
    public async Task FourWrongCodesAtLogin_APasswordOnlyStepUp_AndOneWrongCode_LockTheAccount()
    {
        var (email, factor, client) = await SignedInEnrolledAsync();
        var pending = await Factory.PasswordStepAsync(email);
        for (var i = 0; i < 4; i++) await PostCodeAsync(pending.Challenge, WrongCode(factor));

        Assert.Equal(HttpStatusCode.BadRequest, (await StepUpAsync(client, TestHarness.Password)).StatusCode);
        Assert.Equal(4, (await CountersAsync(factor)).AccessFailed);
        await StepUpAsync(client, TestHarness.Password, WrongCode(factor));

        Assert.NotNull((await CountersAsync(factor)).LockoutEnd);
    }

    // The enrolled twin of StepUp_LockoutTripsOnTheFifthUserAttempt_NotTheThird.
    [Fact]
    public async Task WrongPasswords_LockAnEnrolledUser_OnTheFifth_AndOnlyAnAcceptedCodeResetsTheCount()
    {
        var (_, factor, client) = await SignedInEnrolledAsync();
        for (var i = 0; i < 4; i++) await StepUpAsync(client, WrongPassword);
        Assert.Equal(4, (await CountersAsync(factor)).AccessFailed);

        Assert.NotNull(await GrantOf(await StepUpAsync(client, TestHarness.Password, CodeAt(factor, 2))));
        Assert.Equal(0, (await CountersAsync(factor)).AccessFailed);

        for (var i = 0; i < 4; i++) await StepUpAsync(client, WrongPassword);
        Assert.Null((await CountersAsync(factor)).LockoutEnd);
        await StepUpAsync(client, WrongPassword);
        Assert.NotNull((await CountersAsync(factor)).LockoutEnd);
    }

    // G4.3: the grant a code mints is the one ValidateAsync already checks.
    [Fact]
    public async Task AGrantMintedWithACode_IsSingleUse_AndBoundToTheStampTheLogoutEpochAndTheAccount()
    {
        var (_, factor, client) = await SignedInEnrolledAsync();
        async Task<string> MintAsync(string code) =>
            (await GrantOf(await StepUpAsync(client, TestHarness.Password, code)))!;

        var replayed = await MintAsync(CodeAt(factor, 2));
        Assert.True((await ValidateGrantAsync(factor.AccountId, factor.UserId, replayed)).IsSuccess);
        Assert.False((await ValidateGrantAsync(factor.AccountId, factor.UserId, replayed)).IsSuccess);

        var foreign = await MintAsync(factor.RecoveryCodes[0]);
        Assert.False((await ValidateGrantAsync(Guid.NewGuid(), factor.UserId, foreign)).IsSuccess);

        var loggedOut = await MintAsync(factor.RecoveryCodes[1]);
        using (var scope = Factory.Services.CreateScope())
            await scope.ServiceProvider.GetRequiredService<ISessionAuthenticationService>().RecordLogoutAsync(factor.UserId);
        Assert.False((await ValidateGrantAsync(factor.AccountId, factor.UserId, loggedOut)).IsSuccess);

        var stamped = await MintAsync(factor.RecoveryCodes[2]);
        using (var scope = Factory.Services.CreateScope())
        {
            var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
            Assert.True((await users.UpdateSecurityStampAsync((await users.FindByIdAsync(factor.UserId.ToString()))!)).Succeeded);
        }
        Assert.False((await ValidateGrantAsync(factor.AccountId, factor.UserId, stamped)).IsSuccess);
    }

    // G4.4
    [Fact]
    public async Task TwoConcurrentStepUps_WithOneCode_GiveOneGrant()
    {
        var (_, factor, client) = await SignedInEnrolledAsync();
        var code = CodeAt(factor, 2);

        var answers = await Task.WhenAll(
            StepUpAsync(client, TestHarness.Password, code), StepUpAsync(client, TestHarness.Password, code));

        Assert.Single(answers, answer => answer.StatusCode == HttpStatusCode.OK);
        var refused = Assert.Single(answers, answer => answer.StatusCode != HttpStatusCode.OK);
        Assert.Equal((HttpStatusCode.BadRequest, SecondFactorErrorCodes.Incorrect), (refused.StatusCode, (await ProblemOf(refused)).Title));
        Assert.Equal(0, (await CountersAsync(factor)).AccessFailed);
    }

    [Fact]
    public async Task ACodeAcceptedAtLogin_IsRefusedAtStepUp()
    {
        var (email, factor) = await SeedEnrolledAsync();
        var code = CodeAt(factor, 2);
        var signedIn = await PostCodeAsync((await Factory.PasswordStepAsync(email)).Challenge, code);
        var client = Factory.CreateAuthedClient((await TestHarness.ReadTokensAsync(signedIn)).AccessToken);

        var reuse = await StepUpAsync(client, TestHarness.Password, code);

        Assert.Equal((HttpStatusCode.BadRequest, SecondFactorErrorCodes.Incorrect), (reuse.StatusCode, (await ProblemOf(reuse)).Title));
        Assert.Equal(0, (await CountersAsync(factor)).AccessFailed);
    }

    // G3.6 at step-up, where the password check tracks the user before the lock.
    [Fact]
    public async Task EightConcurrentWrongCodesAtStepUp_ChargeFive_AndLockOnce()
    {
        var (_, factor, client) = await SignedInEnrolledAsync();
        Factory.Sink.Events.Clear();

        var answers = await Task.WhenAll(Enumerable.Range(0, 8)
            .Select(_ => StepUpAsync(client, TestHarness.Password, WrongCode(factor))));

        Assert.All(answers, answer => Assert.Equal(HttpStatusCode.BadRequest, answer.StatusCode));
        var counters = await CountersAsync(factor);
        Assert.Equal(0, counters.AccessFailed);
        Assert.NotNull(counters.LockoutEnd);
        Assert.Equal(5, counters.DailyFailures);
        Assert.Single(Factory.EventsFor(SecurityEvents.AccountLockedOut),
            e => e.Properties["UserId"] is ScalarValue { Value: var id } && id?.ToString() == factor.UserId.ToString());
    }

    // With a weak hash upgraded under Lock #1, a harmless concurrent write
    // between Lock #1 and Lock #2 still lets the enrolled step-up succeed.
    [Fact]
    public async Task APasswordCheck_WithWeakHashAndNonCredentialWriteBeforeSecondLock_StillStepsUp()
    {
        var (_, factor, client) = await SignedInEnrolledAsync();
        await ArmConcurrentWriteBeforeSecondLockAsync(factor, rotateSecurityStamp: false);

        var response = await StepUpAsync(client, TestHarness.Password, CodeAt(factor, 2));

        Assert.True(Factory.BeforeCommand.Fired, "the concurrent write never landed before Lock #2");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    // Decision 11: the code is checked against the stamp the password check
    // committed under Lock #1, so a writer that rotated it before Lock #2
    // supersedes the proof.
    [Fact]
    public async Task AStampRotatedBetweenPasswordCheckAndSecondLock_SupersedesTheProof()
    {
        var (_, factor, client) = await SignedInEnrolledAsync();
        await ArmConcurrentWriteBeforeSecondLockAsync(factor, rotateSecurityStamp: true);
        var before = await CountersAsync(factor);

        var response = await StepUpAsync(client, TestHarness.Password, CodeAt(factor, 2));

        Assert.True(Factory.BeforeCommand.Fired, "the concurrent write never landed before Lock #2");
        Assert.Equal((HttpStatusCode.BadRequest, "Users.CurrentPasswordIncorrect"), (response.StatusCode, (await ProblemOf(response)).Title));
        Assert.Equal(before, await CountersAsync(factor));
    }

    // A successful rehash save rotates the stamp before the code is checked;
    // the binding takes the advanced stamp, so the code still steps up.
    [Fact]
    public async Task APasswordCheck_WhoseRehashSaveSucceeded_StepsUp_AndUpgradesTheHash()
    {
        var (_, factor, client) = await SignedInEnrolledAsync();
        var weakHash = await SeedWeakHashAsync(factor);

        var response = await StepUpAsync(client, TestHarness.Password, CodeAt(factor, 2));

        Assert.NotNull(await GrantOf(response));
        using var scope = Factory.Services.CreateScope();
        var user = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users.AsNoTracking()
            .SingleAsync(u => u.Id == factor.UserId);
        Assert.NotEqual(weakHash, user.PasswordHash);
        Assert.Equal(PasswordVerificationResult.Success, scope.ServiceProvider
            .GetRequiredService<IPasswordHasher<ApplicationUser>>().VerifyHashedPassword(user, user.PasswordHash!, TestHarness.Password));
    }

    [Fact]
    public async Task ARecoveryCode_StepsUpOnce_AndIsAudited()
    {
        var (_, factor, client) = await SignedInEnrolledAsync();

        Assert.NotNull(await GrantOf(await StepUpAsync(client, TestHarness.Password, factor.RecoveryCodes[0])));
        var again = await StepUpAsync(client, TestHarness.Password, factor.RecoveryCodes[0]);

        Assert.Equal(SecondFactorErrorCodes.Incorrect, (await ProblemOf(again)).Title);
        Assert.Equal(9, await RecoveryCodesLeftAsync(factor));
        var details = Assert.Single(await RecoveryAuditDetailsAsync(factor));
        Assert.Equal(9, JsonDocument.Parse(details!).RootElement.GetProperty("remaining").GetInt32());
    }

    [Fact]
    public async Task ASpentDailyBudget_AtStepUp_Is429WithRetryAfter()
    {
        var (_, factor, client) = await SignedInEnrolledAsync();
        var since = Factory.Clock.GetUtcNow();
        await SpendBudgetAsync(factor, since);

        var throttled = await StepUpAsync(client, TestHarness.Password, CodeAt(factor, 2));

        Assert.Equal((HttpStatusCode.TooManyRequests, new RetryLaterError(TimeSpan.Zero).Code),
            (throttled.StatusCode, (await ProblemOf(throttled)).Title));
        var retryAfter = TimeSpan.FromSeconds(double.Parse(throttled.Headers.GetValues("Retry-After").Single()));
        Assert.InRange(retryAfter, TimeSpan.FromHours(24) - TimeSpan.FromMinutes(1), TimeSpan.FromHours(24));
    }

    // G4.5: a lost commit acknowledgement hands out no grant, and the code it
    // spent stays spent.
    [Fact]
    public async Task ACommitFailure_AtStepUp_Is503StepUpRetry_WithNoGrant_AndTheWatermarkStands()
    {
        var (_, factor, client) = await SignedInEnrolledAsync();
        var code = CodeAt(factor, 2);
        var before = await CountersAsync(factor);
        Factory.CommitFault.ArmOnce();

        var response = await StepUpAsync(client, TestHarness.Password, code);

        Assert.Equal((HttpStatusCode.ServiceUnavailable, StepUpErrorCodes.Retry), (response.StatusCode, (await ProblemOf(response)).Title));
        Assert.Equal("30", response.Headers.GetValues("Retry-After").Single());
        Assert.Equal(1, Factory.CommitFault.Commits);
        Assert.True((await CountersAsync(factor)).Watermark > before.Watermark, "the commit that landed raised the watermark");
        Assert.Equal(SecondFactorErrorCodes.Incorrect,
            (await ProblemOf(await StepUpAsync(client, TestHarness.Password, code))).Title);
    }

    // #1626: an unenrolled step-up that writes (resetting failures or
    // rehashing) commits before returning its grant; a post-commit fault hands
    // out no grant.
    [Fact]
    public async Task UnenrolledStepUp_WithAReset_HandsOutNoGrantAfterACommitFault()
    {
        var (session, _) = await PasswordSessionAsync("unenrolled");
        await SetUserAsync(session.AccountId, session.UserId, user => user.AccessFailedCount = 2);
        Factory.CommitFault.ArmOnce();

        var response = await StepUpAsync(session.Client, TestHarness.Password);

        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        Assert.Equal(1, Factory.CommitFault.Commits);
        Assert.False((await TestHarness.ReadProblemAsync(response)).TryGetProperty("token", out _),
            "a failed commit handed out a step-up token");
    }

    // #1626: an unenrolled step-up whose only write is a weak-hash
    // upgrade (AccessFailedCount == 0) commits the rehash and hands out a
    // grant bound to the committed rotated SecurityStamp.
    [Fact]
    public async Task UnenrolledStepUp_WithAWeakHashAndNoFailures_CommitsTheRehash_AndItsGrantValidates()
    {
        var (session, _) = await PasswordSessionAsync("unenrolled");
        Assert.Equal(0, (await CountersAsync(session.AccountId, session.UserId)).AccessFailed);
        var oldHash = await SeedWeakHashAsync(session.UserId);

        var response = await StepUpAsync(session.Client, TestHarness.Password);
        var grant = await GrantOf(response);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.NotNull(grant);
        using (var scope = Factory.Services.CreateScope())
        {
            var user = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users.AsNoTracking()
                .SingleAsync(u => u.Id == session.UserId);
            Assert.NotEqual(oldHash, user.PasswordHash);
            Assert.Equal(PasswordVerificationResult.Success, scope.ServiceProvider
                .GetRequiredService<IPasswordHasher<ApplicationUser>>()
                .VerifyHashedPassword(user, user.PasswordHash!, TestHarness.Password));
        }

        Assert.True((await ValidateGrantAsync(session.AccountId, session.UserId, grant!)).IsSuccess);
    }

    // #1626: an unenrolled step-up with BOTH a weak hash and prior failures
    // commits the upgraded hash AND resets AccessFailedCount to 0 in one write.
    [Fact]
    public async Task UnenrolledStepUp_WithWeakHashAndPriorFailures_CommitsRehashAndResetsFailedCount()
    {
        var (session, _) = await PasswordSessionAsync("unenrolled");
        await SetUserAsync(session.AccountId, session.UserId, user => user.AccessFailedCount = 3);
        var oldHash = await SeedWeakHashAsync(session.UserId);

        var response = await StepUpAsync(session.Client, TestHarness.Password);
        var grant = await GrantOf(response);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.NotNull(grant);
        using (var scope = Factory.Services.CreateScope())
        {
            var user = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users.AsNoTracking()
                .SingleAsync(u => u.Id == session.UserId);
            Assert.NotEqual(oldHash, user.PasswordHash);
            Assert.Equal(0, user.AccessFailedCount);
            Assert.Equal(PasswordVerificationResult.Success, scope.ServiceProvider
                .GetRequiredService<IPasswordHasher<ApplicationUser>>()
                .VerifyHashedPassword(user, user.PasswordHash!, TestHarness.Password));
        }

        Assert.True((await ValidateGrantAsync(session.AccountId, session.UserId, grant!)).IsSuccess);
    }

    [Fact]
    public async Task AFailedUserRowUpdate_BeforeTheCommit_Is409_AndRollsBack_SoTheSameCodeWorks()
    {
        var (_, factor, client) = await SignedInEnrolledAsync();
        var code = CodeAt(factor, 2);
        var before = await CountersAsync(factor);
        Factory.CommandFault.Arm("UPDATE \"AspNetUsers\"", afterExecution: false);

        var response = await StepUpAsync(client, TestHarness.Password, code);

        Assert.Equal((HttpStatusCode.Conflict, "Data conflict"), (response.StatusCode, (await ProblemOf(response)).Title));
        Assert.Equal(before, await CountersAsync(factor));
        Assert.NotNull(await GrantOf(await StepUpAsync(client, TestHarness.Password, code)));
    }

    // C1 (#1279): a caller's transaction could roll a refused outcome's charge
    // back, so the code step refuses to join one.
    [Fact]
    public async Task TheLoginCodeStep_RefusesToRunInACallersTransaction()
    {
        var (email, factor) = await SeedEnrolledAsync();
        var pending = await Factory.PasswordStepAsync(email);
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var identity = scope.ServiceProvider.GetRequiredService<ISessionAuthenticationService>();

        await Assert.ThrowsAsync<InvalidOperationException>(() => TestHarness.InTransactionAsync(db,
            _ => identity.CompleteSecondFactorLoginAsync(pending.Challenge, new SecondFactorInput.Code(WrongCode(factor)))));
    }

    [Fact]
    public async Task AnEnrolledStepUp_RefusesToRunInACallersTransaction()
    {
        var (_, factor) = await SeedEnrolledAsync();
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var stepUp = scope.ServiceProvider.GetRequiredService<IStepUpGrantService>();

        await Assert.ThrowsAsync<InvalidOperationException>(() => TestHarness.InTransactionAsync(db,
            _ => stepUp.IssueAsync(factor.AccountId, factor.UserId, TestHarness.Password, WrongCode(factor), passkey: null)));
    }

    [Fact]
    public async Task AnEnrolledChangePassword_RefusesToRunInACallersTransaction()
    {
        var (_, factor) = await SeedEnrolledAsync();
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var passwords = scope.ServiceProvider.GetRequiredService<IPasswordChangeService>();

        await Assert.ThrowsAsync<InvalidOperationException>(() => TestHarness.InTransactionAsync(db,
            _ => passwords.ChangeOwnPasswordAsync(factor.AccountId, factor.UserId, TestHarness.Password, NewPassword, WrongCode(factor), passkey: null)));
    }

    [Fact]
    public async Task AnEnrolmentConfirm_RefusesToRunInACallersTransaction()
    {
        var (_, factor) = await SeedEnrolledAsync();
        using var scope = Factory.Services.CreateScope().ResolveTenantAndActor(factor.AccountId, factor.UserId);
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var identity = scope.ServiceProvider.GetRequiredService<IUserFactorManagementService>();

        await Assert.ThrowsAsync<InvalidOperationException>(() => TestHarness.InTransactionAsync(db,
            _ => identity.ConfirmTwoFactorEnrolmentAsync(factor.AccountId, factor.UserId, WrongCode(factor))));
    }

    // The SPA sends an empty field as no code.
    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public async Task AnEmptyCode_AtStepUp_IsNoCode(string code)
    {
        var (_, factor, client) = await SignedInEnrolledAsync();

        var response = await client.PostWithKeyAsync(StepUpPath, Guid.NewGuid().ToString(), new { password = TestHarness.Password, code });

        Assert.Equal((HttpStatusCode.BadRequest, SecondFactorErrorCodes.Required), (response.StatusCode, (await ProblemOf(response)).Title));
        Assert.Equal(0, (await CountersAsync(factor)).AccessFailed);
    }
}
