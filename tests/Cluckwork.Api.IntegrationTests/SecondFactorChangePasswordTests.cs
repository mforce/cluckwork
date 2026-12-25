using System.Net;
using System.Security.Cryptography;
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

namespace Cluckwork.Api.IntegrationTests;

// #1279, #1625: change-password with a code (#1274 decision 11), guards G4.5
// and G4.6, G4.1 and G4.4 over /auth/change-password, and shared lockout and
// telemetry enforcement across unenrolled and enrolled paths.
[Collection(SecondFactorCollection.Name)]
public sealed class SecondFactorChangePasswordTests(SecondFactorFactory factory) : SecondFactorTestScope(factory)
{
    [Theory]
    [InlineData("unenrolled")]
    [InlineData("totp")]
    [InlineData("recovery")]
    public async Task AnAcceptedChange_SwapsThePassword_AndEndsTheActingSession(string kind)
    {
        var (session, code) = await PasswordSessionAsync(kind);

        var response = await ChangePasswordAsync(session.Client, TestHarness.Password, NewPassword, code);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var (activeTokens, auditCount) = await Factory.WithTenantScopeAsync(session.AccountId, async db =>
        {
            var active = await db.RefreshTokens.AsNoTracking()
                .Where(t => t.UserId == session.UserId && t.RevokedAt == null)
                .Select(t => t.SignedInAt)
                .ToListAsync();
            var changed = await db.AuditEvents.AsNoTracking()
                .CountAsync(e => e.EntityId == session.UserId && e.Action == AuditActions.UserPasswordChanged);
            return (active, changed);
        });
        var signedInAt = Assert.Single(activeTokens);
        Assert.Equal(kind != "unenrolled", signedInAt is not null);
        Assert.Equal(1, auditCount);
        Assert.True(await PasswordSignsInAsync(session.Email, NewPassword));
        Assert.False(await PasswordSignsInAsync(session.Email, TestHarness.Password));
        Assert.Equal(HttpStatusCode.Unauthorized, await RefreshStatusAsync(session, session.Tokens.RefreshToken));
        if (kind == "recovery")
        {
            Assert.Equal(9, await RecoveryCodesLeftAsync(session.Factor!));
            var details = Assert.Single(await RecoveryAuditDetailsAsync(session.Factor!));
            Assert.Equal(9, JsonDocument.Parse(details!).RootElement.GetProperty("remaining").GetInt32());
        }
    }

    [Fact]
    public async Task AWrongCurrentPassword_ForAnUnenrolledUser_ChargesLockout_LogsOnce_AndLocksOnFifthAttempt()
    {
        var (session, _) = await PasswordSessionAsync("unenrolled");

        for (var attempt = 1; attempt <= 4; attempt++)
        {
            Factory.Sink.Events.Clear();
            var refused = await ChangePasswordAsync(session.Client, WrongPassword, NewPassword, code: null);
            Assert.Equal((HttpStatusCode.BadRequest, "Users.CurrentPasswordIncorrect"), (refused.StatusCode, (await ProblemOf(refused)).Title));
            AssertIdentityFree(SecurityEvents.LoginFailed, before: 0, allowAccountId: true,
                session.Email, session.UserId.ToString(), session.UserId.ToString("N"), WrongPassword, NewPassword);
            Assert.Empty(Factory.EventsFor(SecurityEvents.AccountLockedOut));
            var state = await CountersAsync(session.AccountId, session.UserId);
            Assert.Equal(attempt, state.AccessFailed);
            Assert.Null(state.LockoutEnd);
        }

        Factory.Sink.Events.Clear();
        var fifth = await ChangePasswordAsync(session.Client, WrongPassword, NewPassword, code: null);
        Assert.Equal((HttpStatusCode.BadRequest, "Users.CurrentPasswordIncorrect"), (fifth.StatusCode, (await ProblemOf(fifth)).Title));
        // AccountLockedOut intentionally carries UserId; LoginFailed itself stays identity-free.
        AssertIdentityFree(SecurityEvents.LoginFailed, before: 0, allowAccountId: true,
            session.Email, WrongPassword, NewPassword);
        var fifthLoginFailed = Assert.Single(Factory.EventsFor(SecurityEvents.LoginFailed));
        Assert.False(fifthLoginFailed.Properties.ContainsKey("UserId"));
        var lockedOut = Assert.Single(Factory.EventsFor(SecurityEvents.AccountLockedOut));
        Assert.Contains(session.UserId.ToString(), lockedOut.Properties["UserId"].ToString(), StringComparison.OrdinalIgnoreCase);
        Assert.NotNull((await CountersAsync(session.AccountId, session.UserId)).LockoutEnd);

        Factory.Sink.Events.Clear();
        var whileLocked = await ChangePasswordAsync(session.Client, TestHarness.Password, NewPassword, code: null);
        Assert.Equal((HttpStatusCode.BadRequest, "Users.CurrentPasswordIncorrect"), (whileLocked.StatusCode, (await ProblemOf(whileLocked)).Title));
        AssertIdentityFree(SecurityEvents.LoginFailed, before: 0, allowAccountId: true,
            session.Email, session.UserId.ToString(), session.UserId.ToString("N"), TestHarness.Password, NewPassword);
        Assert.Empty(Factory.EventsFor(SecurityEvents.AccountLockedOut));
        Assert.False(await PasswordSignsInAsync(session.Email, NewPassword));
    }

    [Fact]
    public async Task AnAcceptedUnenrolledChange_ResetsAccessFailedCount()
    {
        var (session, _) = await PasswordSessionAsync("unenrolled");
        for (var i = 0; i < 4; i++)
            await ChangePasswordAsync(session.Client, WrongPassword, NewPassword, code: null);
        Assert.Equal(4, (await CountersAsync(session.AccountId, session.UserId)).AccessFailed);

        var accepted = await ChangePasswordAsync(session.Client, TestHarness.Password, NewPassword, code: null);

        Assert.Equal(HttpStatusCode.OK, accepted.StatusCode);
        var after = await CountersAsync(session.AccountId, session.UserId);
        Assert.Equal(0, after.AccessFailed);
        Assert.Null(after.LockoutEnd);
    }

    [Fact]
    public async Task AWeakNewPassword_ForAnUnenrolledUser_RunsAfterCurrentPasswordCheck_AndPreservesFailureCount()
    {
        var (session, _) = await PasswordSessionAsync("unenrolled");
        Factory.Sink.Events.Clear();

        var wrongCurrent = await ChangePasswordAsync(session.Client, WrongPassword, WeakPassword(), code: null);
        Assert.Equal((HttpStatusCode.BadRequest, "Users.CurrentPasswordIncorrect"), (wrongCurrent.StatusCode, (await ProblemOf(wrongCurrent)).Title));
        Assert.Equal(1, (await CountersAsync(session.AccountId, session.UserId)).AccessFailed);
        Assert.Single(Factory.EventsFor(SecurityEvents.LoginFailed));

        Factory.Sink.Events.Clear();
        var rightCurrent = await ChangePasswordAsync(session.Client, TestHarness.Password, WeakPassword(), code: null);
        Assert.Equal((HttpStatusCode.BadRequest, "Users.PasswordRejected"), (rightCurrent.StatusCode, (await ProblemOf(rightCurrent)).Title));
        Assert.Equal(1, (await CountersAsync(session.AccountId, session.UserId)).AccessFailed);
        Assert.Empty(Factory.EventsFor(SecurityEvents.LoginFailed));
        Assert.True(await PasswordSignsInAsync(session.Email, TestHarness.Password));
    }

    [Fact]
    public async Task AnUnenrolledPasswordCheck_WithWeakHashAndConcurrentStampWriteBeforeLock_StillChangesThePassword()
    {
        var (session, _) = await PasswordSessionAsync("unenrolled");
        await SetUserAsync(session.AccountId, session.UserId, u => u.AccessFailedCount = 2);
        await SeedWeakHashAsync(session.UserId);
        Factory.BeforeCommand.Arm("FOR NO KEY UPDATE", async () =>
        {
            using var scope = Factory.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>().Database;
            var concurrencyStamp = Guid.NewGuid().ToString();
            await db.ExecuteSqlInterpolatedAsync(
                $"""UPDATE "AspNetUsers" SET "ConcurrencyStamp" = {concurrencyStamp} WHERE "Id" = {session.UserId}""");
        });

        var response = await ChangePasswordAsync(session.Client, TestHarness.Password, NewPassword, code: null);

        Assert.True(Factory.BeforeCommand.Fired, "the concurrent write never landed before UserRowLock");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(0, (await CountersAsync(session.AccountId, session.UserId)).AccessFailed);
        Assert.True(await PasswordSignsInAsync(session.Email, NewPassword));
    }

    [Theory]
    [InlineData("securityStamp")]
    [InlineData("epoch")]
    [InlineData("disabled")]
    [InlineData("lockedOut")]
    [InlineData("enrolled")]
    public async Task AnUnenrolledPasswordCheck_WithDisqualifyingWriteBeforeLock_FailsClosed(string mutation)
    {
        var (session, _) = await PasswordSessionAsync("unenrolled");
        await SeedWeakHashAsync(session.UserId);
        Factory.BeforeCommand.Arm("FOR NO KEY UPDATE", async () =>
        {
            using var scope = Factory.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var stamp = Guid.NewGuid().ToString();
            var target = db.Users.Where(u => u.Id == session.UserId);
            switch (mutation)
            {
                case "securityStamp":
                    await target.ExecuteUpdateAsync(s => s
                        .SetProperty(u => u.ConcurrencyStamp, stamp)
                        .SetProperty(u => u.SecurityStamp, Guid.NewGuid().ToString("N")));
                    break;
                case "epoch":
                    await target.ExecuteUpdateAsync(s => s
                        .SetProperty(u => u.ConcurrencyStamp, stamp)
                        .SetProperty(u => u.CredentialEpoch, u => u.CredentialEpoch + 1));
                    break;
                case "disabled":
                    await target.ExecuteUpdateAsync(s => s
                        .SetProperty(u => u.ConcurrencyStamp, stamp)
                        .SetProperty(u => u.DisabledAt, Factory.Clock.GetUtcNow()));
                    break;
                case "lockedOut":
                    await target.ExecuteUpdateAsync(s => s
                        .SetProperty(u => u.ConcurrencyStamp, stamp)
                        .SetProperty(u => u.LockoutEnd, Factory.Clock.GetUtcNow().AddMinutes(15)));
                    break;
                case "enrolled":
                    await target.ExecuteUpdateAsync(s => s
                        .SetProperty(u => u.ConcurrencyStamp, stamp)
                        .SetProperty(u => u.TwoFactorEnabled, true));
                    break;
                default:
                    throw new ArgumentOutOfRangeException(nameof(mutation));
            }
        });

        var response = await ChangePasswordAsync(session.Client, TestHarness.Password, NewPassword, code: null);

        Assert.True(Factory.BeforeCommand.Fired, "the concurrent write never landed before UserRowLock");
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("Users.CurrentPasswordIncorrect", (await ProblemOf(response)).Title);
        Assert.False(await PasswordSignsInAsync(session.Email, NewPassword));
    }

    // G4.6
    [Fact]
    public async Task AnEnrolledUser_WithoutACode_Is400SecondFactorRequired_AndNothingChanges()
    {
        var (session, _) = await PasswordSessionAsync("totp");
        var before = await PasswordStateAsync(session);

        var response = await ChangePasswordAsync(session.Client, TestHarness.Password, NewPassword, code: null);

        Assert.Equal((HttpStatusCode.BadRequest, SecondFactorErrorCodes.Required), (response.StatusCode, (await ProblemOf(response)).Title));
        Assert.Equal(before, await PasswordStateAsync(session));
    }

    [Fact]
    public async Task AWrongCode_IsStepUpsBody_IsChargedOnce_AndChangesNothingElse()
    {
        var (session, _) = await PasswordSessionAsync("totp");
        var before = await PasswordStateAsync(session);
        var atStepUp = await ProblemOf(await StepUpAsync(session.Client, TestHarness.Password, WrongCode(session.Factor!)));

        var response = await ChangePasswordAsync(session.Client, TestHarness.Password, NewPassword, WrongCode(session.Factor!));

        Assert.Equal(atStepUp, await ProblemOf(response));
        Assert.Equal((HttpStatusCode.BadRequest, SecondFactorErrorCodes.Incorrect), (atStepUp.Status, atStepUp.Title));
        var after = await PasswordStateAsync(session);
        Assert.Equal(before with { AccessFailed = 2, DailyFailures = 2 }, after);
        Assert.True(await PasswordSignsInAsync(session.Email, TestHarness.Password));
        Assert.Equal(HttpStatusCode.OK, await RefreshStatusAsync(session, session.Tokens.RefreshToken));
    }

    // The validators run before the code, so a weak password is the answer and
    // a wrong code sent with it is never checked or charged.
    [Fact]
    public async Task AWeakNewPassword_WithAWrongCode_IsRejectedAsWeak_AndChargesNothing()
    {
        var (session, _) = await PasswordSessionAsync("totp");
        var before = await CountersAsync(session.Factor!);

        var response = await ChangePasswordAsync(session.Client, TestHarness.Password, WeakPassword(), WrongCode(session.Factor!));

        Assert.Equal((HttpStatusCode.BadRequest, "Users.PasswordRejected"), (response.StatusCode, (await ProblemOf(response)).Title));
        Assert.Equal(before, await CountersAsync(session.Factor!));
    }

    [Fact]
    public async Task AWeakNewPassword_WithAValidCode_SpendsNoCode()
    {
        var (session, code) = await PasswordSessionAsync("totp");
        var before = await CountersAsync(session.Factor!);

        var response = await ChangePasswordAsync(session.Client, TestHarness.Password, WeakPassword(), code);

        Assert.Equal((HttpStatusCode.BadRequest, "Users.PasswordRejected"), (response.StatusCode, (await ProblemOf(response)).Title));
        Assert.Equal(before, await CountersAsync(session.Factor!));
        Assert.Equal(HttpStatusCode.OK, (await ChangePasswordAsync(session.Client, TestHarness.Password, NewPassword, code)).StatusCode);
    }

    [Fact]
    public async Task AWrongCurrentPassword_ForAnEnrolledUser_IsChargedAndFiresOneLoginFailed()
    {
        var (session, code) = await PasswordSessionAsync("totp");
        Factory.Sink.Events.Clear();

        var response = await ChangePasswordAsync(session.Client, WrongPassword, NewPassword, code);

        Assert.Equal((HttpStatusCode.BadRequest, "Users.CurrentPasswordIncorrect"), (response.StatusCode, (await ProblemOf(response)).Title));
        var failed = Assert.Single(Factory.EventsFor(SecurityEvents.LoginFailed));
        Assert.False(failed.Properties.ContainsKey("UserId"));
        Assert.False(failed.Properties.ContainsKey("Email"));
        Assert.True(failed.Properties.ContainsKey("ClientIp"));
        Assert.Equal(1, (await CountersAsync(session.Factor!)).AccessFailed);
    }

    [Fact]
    public async Task ALockedEnrolledUser_IsAWrongCurrentPassword()
    {
        var (session, code) = await PasswordSessionAsync("totp");
        for (var i = 0; i < 5; i++)
            await ChangePasswordAsync(session.Client, TestHarness.Password, NewPassword, WrongCode(session.Factor!));
        Assert.NotNull((await CountersAsync(session.Factor!)).LockoutEnd);

        var response = await ChangePasswordAsync(session.Client, TestHarness.Password, NewPassword, code);

        Assert.Equal((HttpStatusCode.BadRequest, "Users.CurrentPasswordIncorrect"), (response.StatusCode, (await ProblemOf(response)).Title));
        Assert.False(await PasswordSignsInAsync(session.Email, NewPassword));
    }

    // The password was checked under Lock #1 against one epoch, and Lock #2
    // (second-factor verification) found another.
    [Fact]
    public async Task ASupersededAttempt_IsAWrongCurrentPassword_NeverA401()
    {
        var (session, code) = await PasswordSessionAsync("totp");
        var locks = 0;
        Factory.BeforeCommand.Arm("FOR NO KEY UPDATE", async () =>
        {
            if (Interlocked.Increment(ref locks) != 2)
                return;
            using var scope = Factory.Services.CreateScope();
            await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users.Where(u => u.Id == session.UserId)
                .ExecuteUpdateAsync(s => s.SetProperty(u => u.CredentialEpoch, u => u.CredentialEpoch + 1));
        }, times: 2);

        var response = await ChangePasswordAsync(session.Client, TestHarness.Password, NewPassword, code);

        Assert.Equal(2, Volatile.Read(ref locks));
        Assert.Equal((HttpStatusCode.BadRequest, "Users.CurrentPasswordIncorrect"), (response.StatusCode, (await ProblemOf(response)).Title));
        Assert.False(await PasswordSignsInAsync(session.Email, NewPassword));
    }

    // #1626: unenrolled password change now serializes through
    // PasswordVerificationGate and UserRowLock, so concurrent attempts cannot
    // lose an optimistic concurrency check: one changes the password and the
    // loser sees the rotated password and answers 400 Users.CurrentPasswordIncorrect.
    [Fact]
    public async Task TwoConcurrentUnenrolledChanges_ChangeThePasswordOnce()
    {
        var (session, _) = await PasswordSessionAsync("unenrolled");
        var arrived = 0;
        var bothPassedMiddleware = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        // Rendezvous on FindPreGateBindingAsync (after CredentialEpochMiddleware,
        // before PasswordVerificationGate) so both requests pass epoch validation
        // without deadlocking the per-user gate key.
        Factory.BeforeCommand.Arm("SELECT a.\"NormalizedEmail\"", () =>
        {
            if (Interlocked.Increment(ref arrived) == 2)
                bothPassedMiddleware.SetResult();
            return bothPassedMiddleware.Task.WaitAsync(TimeSpan.FromSeconds(30));
        }, times: 2);

        var otherPassword = NewPassword + "2";
        var answers = await Task.WhenAll(
            ChangePasswordAsync(session.Client, TestHarness.Password, NewPassword, code: null),
            ChangePasswordAsync(session.Client, TestHarness.Password, otherPassword, code: null));

        Assert.Equal(2, Volatile.Read(ref arrived));
        var winner = Assert.Single(answers, answer => answer.StatusCode == HttpStatusCode.OK);
        var refused = Assert.Single(answers, answer => answer.StatusCode != HttpStatusCode.OK);
        Assert.Equal((HttpStatusCode.BadRequest, "Users.CurrentPasswordIncorrect"), (refused.StatusCode, (await ProblemOf(refused)).Title));
        var firstWon = winner == answers[0];
        Assert.True(await PasswordSignsInAsync(session.Email, firstWon ? NewPassword : otherPassword));
        Assert.False(await PasswordSignsInAsync(session.Email, firstWon ? otherPassword : NewPassword));
    }

    [Fact]
    public async Task ASpentDailyBudget_AtChangePassword_Is429WithRetryAfter()
    {
        var (session, code) = await PasswordSessionAsync("totp");
        await SpendBudgetAsync(session.Factor!, Factory.Clock.GetUtcNow());

        var response = await ChangePasswordAsync(session.Client, TestHarness.Password, NewPassword, code);

        Assert.Equal((HttpStatusCode.TooManyRequests, new RetryLaterError(TimeSpan.Zero).Code),
            (response.StatusCode, (await ProblemOf(response)).Title));
        var retryAfter = TimeSpan.FromSeconds(double.Parse(response.Headers.GetValues("Retry-After").Single()));
        Assert.InRange(retryAfter, TimeSpan.FromHours(24) - TimeSpan.FromMinutes(1), TimeSpan.FromHours(24));
    }

    [Fact]
    public async Task AnUnreadableKey_RefusesAnAuthenticatorCode_AndARecoveryCodeStillWorks()
    {
        var (session, code) = await PasswordSessionAsync("totp");
        using (var scope = Factory.Services.CreateScope())
            await scope.ServiceProvider.GetRequiredService<AppDbContext>().UserTokens
                .Where(t => t.UserId == session.UserId && t.LoginProvider == "Cluckwork" && t.Name == "AuthenticatorKey")
                .ExecuteUpdateAsync(s => s.SetProperty(t => t.Value, Convert.ToBase64String(RandomNumberGenerator.GetBytes(48))));

        var refused = await ChangePasswordAsync(session.Client, TestHarness.Password, NewPassword, code);
        Assert.Equal((HttpStatusCode.BadRequest, SecondFactorErrorCodes.KeyUnavailable), (refused.StatusCode, (await ProblemOf(refused)).Title));

        var recovered = await ChangePasswordAsync(session.Client, TestHarness.Password, NewPassword, session.Factor!.RecoveryCodes[0]);
        Assert.Equal(HttpStatusCode.OK, recovered.StatusCode);
    }

    // Over HTTP the epoch check answers 401 first.
    [Fact]
    public async Task AMissingUser_IsAWrongCurrentPassword()
    {
        using var scope = Factory.Services.CreateScope();
        var passwords = scope.ServiceProvider.GetRequiredService<IPasswordChangeService>();

        var result = await passwords.ChangeOwnPasswordAsync(Guid.NewGuid(), Guid.NewGuid(), TestHarness.Password, NewPassword, code: null, passkey: null);

        Assert.Equal("Users.CurrentPasswordIncorrect", result.Error.Code);
    }

    // Decision 8: the pair proves both factors, so its lineage starts at the change.
    [Fact]
    public async Task AChangeWithACode_StartsTheEnrolledSessionCapAgain()
    {
        var (session, _) = await PasswordSessionAsync("totp");
        Factory.Clock.Advance(TimeSpan.FromDays(10));
        var changed = await ChangePasswordAsync(session.Client, TestHarness.Password, NewPassword, CodeAt(session.Factor!, 1));
        Assert.Equal(HttpStatusCode.OK, changed.StatusCode);

        Factory.Clock.Advance(TimeSpan.FromDays(29));
        var inside = await Factory.CreateClient(TestHarness.Cookieless(Factory)).PostRefreshAsync(
            TestHarness.ExtractRefreshCookie(changed, session.AccountId), expectedAccount: session.AccountId.ToString());
        Assert.Equal(HttpStatusCode.OK, inside.StatusCode);

        Factory.Clock.Advance(TimeSpan.FromDays(1) + TimeSpan.FromMinutes(1));
        Assert.Equal(HttpStatusCode.Unauthorized,
            await RefreshStatusAsync(session, TestHarness.ExtractRefreshCookie(inside, session.AccountId)));
    }

    // G4.1 and G4.4 over change-password.
    [Fact]
    public async Task FiveWrongCodesAtChangePassword_LockTheAccount()
    {
        var (session, _) = await PasswordSessionAsync("totp");

        for (var i = 0; i < 4; i++)
            await ChangePasswordAsync(session.Client, TestHarness.Password, NewPassword, WrongCode(session.Factor!));
        Assert.Null((await CountersAsync(session.Factor!)).LockoutEnd);
        await ChangePasswordAsync(session.Client, TestHarness.Password, NewPassword, WrongCode(session.Factor!));

        Assert.NotNull((await CountersAsync(session.Factor!)).LockoutEnd);
    }

    // The login and change-password share one lockout, and a password-only
    // attempt clears nothing.
    [Fact]
    public async Task FourWrongCodesAtLogin_APasswordOnlyChange_AndOneWrongCode_LockTheAccount()
    {
        var (session, _) = await PasswordSessionAsync("totp");
        var pending = await Factory.PasswordStepAsync(session.Email);
        for (var i = 0; i < 4; i++) await PostCodeAsync(pending.Challenge, WrongCode(session.Factor!));

        var passwordOnly = await ChangePasswordAsync(session.Client, TestHarness.Password, NewPassword, code: null);
        Assert.Equal((HttpStatusCode.BadRequest, SecondFactorErrorCodes.Required), (passwordOnly.StatusCode, (await ProblemOf(passwordOnly)).Title));
        Assert.Equal(4, (await CountersAsync(session.Factor!)).AccessFailed);
        await ChangePasswordAsync(session.Client, TestHarness.Password, NewPassword, WrongCode(session.Factor!));

        Assert.NotNull((await CountersAsync(session.Factor!)).LockoutEnd);
    }

    // The enrolled twin of StepUp_LockoutTripsOnTheFifthUserAttempt_NotTheThird
    // at change-password: wrong passwords and a wrong code share one count,
    // and a right password resets nothing.
    [Fact]
    public async Task FourWrongPasswords_ThenTheRightPasswordWithAWrongCode_LockTheAccount()
    {
        var (session, _) = await PasswordSessionAsync("totp");
        for (var i = 0; i < 4; i++)
            await ChangePasswordAsync(session.Client, WrongPassword, NewPassword, CodeAt(session.Factor!, 2));
        var afterFour = await CountersAsync(session.Factor!);
        Assert.Equal(4, afterFour.AccessFailed);
        Assert.Null(afterFour.LockoutEnd);

        await ChangePasswordAsync(session.Client, TestHarness.Password, NewPassword, WrongCode(session.Factor!));

        Assert.NotNull((await CountersAsync(session.Factor!)).LockoutEnd);
    }

    // G4.4 over change-password. One change lands; the other is refused as a
    // wrong current password. VerifyAsync checks the binding (the first change
    // moves the epoch and rotates the stamp), then the code watermark.
    // The first request waits at the user-row lock until the second arrives,
    // so both pass CredentialEpochMiddleware on the old epoch. A request that
    // starts after the first commits is refused there as superseded (401),
    // as CredentialEpochTests pins (#1434).
    [Fact]
    public async Task TwoConcurrentChanges_WithOneCode_ChangeThePasswordOnce()
    {
        var (session, code) = await PasswordSessionAsync("totp");
        await AssertOneConcurrentChangeAsync(session, code!, code!);
    }

    [Fact]
    public async Task TwoConcurrentChanges_WithDistinctRecoveryCodes_ChangeThePasswordOnce()
    {
        var session = await PasswordSessionAsync(enrolled: true);
        var codes = session.Factor!.RecoveryCodes;
        Assert.NotEqual(codes[0], codes[1]);
        await AssertOneConcurrentChangeAsync(session, codes[0], codes[1]);
    }

    private async Task AssertOneConcurrentChangeAsync(PasswordSession session, string firstCode, string secondCode)
    {
        var arrived = 0;
        var bothPassedMiddleware = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        // Rendezvous on FindPreGateBindingAsync (after CredentialEpochMiddleware,
        // before PasswordVerificationGate) so both requests pass epoch validation
        // without deadlocking the per-user gate key.
        Factory.BeforeCommand.Arm("SELECT a.\"NormalizedEmail\"", () =>
        {
            if (Interlocked.Increment(ref arrived) == 2)
                bothPassedMiddleware.SetResult();
            return bothPassedMiddleware.Task.WaitAsync(TimeSpan.FromSeconds(30));
        }, times: 2);

        var otherPassword = NewPassword + "2";
        var answers = await Task.WhenAll(
            ChangePasswordAsync(session.Client, TestHarness.Password, NewPassword, firstCode),
            ChangePasswordAsync(session.Client, TestHarness.Password, otherPassword, secondCode));

        Assert.True(Volatile.Read(ref arrived) == 2,
            $"{Volatile.Read(ref arrived)} of the 2 requests reached the gate-entry rendezvous; the other never arrived");
        var winner = Assert.Single(answers, answer => answer.StatusCode == HttpStatusCode.OK);
        var refused = Assert.Single(answers, answer => answer.StatusCode != HttpStatusCode.OK);
        Assert.Equal((HttpStatusCode.BadRequest, "Users.CurrentPasswordIncorrect"), (refused.StatusCode, (await ProblemOf(refused)).Title));
        var firstWon = winner == answers[0];
        Assert.True(await PasswordSignsInAsync(session.Email, firstWon ? NewPassword : otherPassword));
        Assert.False(await PasswordSignsInAsync(session.Email, firstWon ? otherPassword : NewPassword));
    }

    // With a weak hash upgraded under Lock #1, a harmless concurrent write
    // between Lock #1 and Lock #2 still lets the enrolled change succeed.
    [Fact]
    public async Task APasswordCheck_WithWeakHashAndNonCredentialWriteBeforeSecondLock_StillChangesThePassword()
    {
        var (session, code) = await PasswordSessionAsync("totp");
        await ArmConcurrentWriteBeforeSecondLockAsync(session.Factor!, rotateSecurityStamp: false);

        var response = await ChangePasswordAsync(session.Client, TestHarness.Password, NewPassword, code);

        Assert.True(Factory.BeforeCommand.Fired, "the concurrent write never landed before Lock #2");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    // The successful-rehash twin: the rehash save advances the stamp, and the
    // change still goes through for both unenrolled and enrolled users.
    [Theory]
    [InlineData("unenrolled")]
    [InlineData("totp")]
    public async Task APasswordCheck_WhoseRehashSaveSucceeded_StillChangesThePassword(string kind)
    {
        var (session, code) = await PasswordSessionAsync(kind);
        await SeedWeakHashAsync(session.UserId);

        var response = await ChangePasswordAsync(session.Client, TestHarness.Password, NewPassword, code);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.False(string.IsNullOrEmpty((await TestHarness.ReadTokensAsync(response)).AccessToken), "the change handed out no pair");
        Assert.True(await PasswordSignsInAsync(session.Email, NewPassword));
    }

    // #1626: when the current password is valid and needs a rehash, a
    // rejected new password still commits the upgraded hash while preserving
    // prior failures.
    [Theory]
    [InlineData("unenrolled")]
    [InlineData("totp")]
    public async Task WeakNewPassword_PreservesTheRehashAndPriorFailureCount(string kind)
    {
        var (session, code) = await PasswordSessionAsync(kind);
        await SetUserAsync(session.AccountId, session.UserId, user => user.AccessFailedCount = 2);
        var oldHash = await SeedWeakHashAsync(session.UserId);

        var response = await ChangePasswordAsync(session.Client, TestHarness.Password, WeakPassword(), code);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("Users.PasswordRejected", (await ProblemOf(response)).Title);
        var state = await PasswordStateAsync(session);
        Assert.NotEqual(oldHash, state.PasswordHash);
        Assert.Equal(2, state.AccessFailed);
        using var scope = Factory.Services.CreateScope();
        var user = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users.AsNoTracking()
            .SingleAsync(candidate => candidate.Id == session.UserId);
        Assert.Equal(PasswordVerificationResult.Success, scope.ServiceProvider
            .GetRequiredService<IPasswordHasher<ApplicationUser>>()
            .VerifyHashedPassword(user, user.PasswordHash!, TestHarness.Password));
    }

    // #1626: an enrolled user's change-password with a weak stored hash commits
    // the upgraded hash under Lock #1 even when the second factor is missing so
    // the rehash is never lost on the second-factor branch.
    [Fact]
    public async Task EnrolledChangePassword_WithWeakHashAndMissingCode_CommitsRehashBeforeRefusing()
    {
        var (session, _) = await PasswordSessionAsync("totp");
        var oldHash = await SeedWeakHashAsync(session.UserId);

        var response = await ChangePasswordAsync(session.Client, TestHarness.Password, NewPassword, code: null);

        Assert.Equal((HttpStatusCode.BadRequest, SecondFactorErrorCodes.Required), (response.StatusCode, (await ProblemOf(response)).Title));
        var state = await PasswordStateAsync(session);
        Assert.NotEqual(oldHash, state.PasswordHash);
        using var scope = Factory.Services.CreateScope();
        var user = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users.AsNoTracking()
            .SingleAsync(candidate => candidate.Id == session.UserId);
        Assert.Equal(PasswordVerificationResult.Success, scope.ServiceProvider
            .GetRequiredService<IPasswordHasher<ApplicationUser>>()
            .VerifyHashedPassword(user, user.PasswordHash!, TestHarness.Password));
    }

    // The SPA sends an empty field as no code.
    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public async Task AnEmptyCode_AtChangePassword_IsNoCode(string code)
    {
        var (session, _) = await PasswordSessionAsync("totp");

        var response = await ChangePasswordAsync(session.Client, TestHarness.Password, NewPassword, code);

        Assert.Equal((HttpStatusCode.BadRequest, SecondFactorErrorCodes.Required), (response.StatusCode, (await ProblemOf(response)).Title));
        Assert.Equal(0, (await CountersAsync(session.Factor!)).AccessFailed);
    }

    [Fact]
    public async Task ACodeAcceptedAtLogin_IsRefusedAtChangePassword()
    {
        var (email, factor) = await SeedEnrolledAsync();
        var code = CodeAt(factor, 1);
        var signedIn = await PostCodeAsync((await Factory.PasswordStepAsync(email)).Challenge, code);
        var client = Factory.CreateAuthedClient((await TestHarness.ReadTokensAsync(signedIn)).AccessToken);

        var reuse = await ChangePasswordAsync(client, TestHarness.Password, NewPassword, code);

        Assert.Equal((HttpStatusCode.BadRequest, SecondFactorErrorCodes.Incorrect), (reuse.StatusCode, (await ProblemOf(reuse)).Title));
        Assert.False(await PasswordSignsInAsync(email, NewPassword));
    }

    // G4.5: a fault before the commit rolls everything back, and the same code
    // is accepted again.
    public static TheoryData<string, string, HttpStatusCode> FaultsBeforeTheCommit => new()
    {
        { "unenrolled", "INSERT INTO refresh_tokens", HttpStatusCode.Conflict },
        { "unenrolled", "UPDATE refresh_tokens", HttpStatusCode.InternalServerError },
        { "totp", "INSERT INTO refresh_tokens", HttpStatusCode.Conflict },
        { "totp", "UPDATE refresh_tokens", HttpStatusCode.InternalServerError },
        { "recovery", "INSERT INTO refresh_tokens", HttpStatusCode.Conflict },
        { "recovery", "UPDATE refresh_tokens", HttpStatusCode.InternalServerError },
    };

    [Theory]
    [MemberData(nameof(FaultsBeforeTheCommit))]
    public async Task AFaultBeforeTheCommit_RollsTheChangeBack(string kind, string command, HttpStatusCode expected)
    {
        var (session, code) = await PasswordSessionAsync(kind);
        var before = await PasswordStateAsync(session);
        Factory.CommandFault.Arm(command, afterExecution: false);

        var response = await ChangePasswordAsync(session.Client, TestHarness.Password, NewPassword, code);

        Assert.Equal(expected, response.StatusCode);
        Assert.Equal(before, await PasswordStateAsync(session));
        Assert.Equal(0, await Factory.WithTenantScopeAsync(session.AccountId, db =>
            db.AuditEvents.AsNoTracking().CountAsync(e => e.EntityId == session.UserId && e.Action == AuditActions.UserPasswordChanged)));
        Assert.True(await PasswordSignsInAsync(session.Email, TestHarness.Password));
        Assert.Equal(HttpStatusCode.OK, (await ChangePasswordAsync(session.Client, TestHarness.Password, NewPassword, code)).StatusCode);
    }

    // The commit lands and its acknowledgement is lost: today's 500, no pair.
    [Theory]
    [InlineData("unenrolled")]
    [InlineData("totp")]
    [InlineData("recovery")]
    public async Task ACommitFailure_AtChangePassword_Is500WithNoPair(string kind)
    {
        var (session, code) = await PasswordSessionAsync(kind);
        Factory.CommitFault.ArmOnce();

        var response = await ChangePasswordAsync(session.Client, TestHarness.Password, NewPassword, code);
        // Read before any follow-up request commits or signs in.
        var commits = Factory.CommitFault.Commits;
        int? codesLeft = kind == "recovery" ? await RecoveryCodesLeftAsync(session.Factor!) : null;

        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        Assert.Equal(1, commits);
        Assert.False(response.Headers.Contains("Set-Cookie"), "a failed commit handed out a refresh cookie");
        Assert.False((await TestHarness.ReadProblemAsync(response)).TryGetProperty("accessToken", out _),
            "a failed commit handed out an access token");
        if (kind == "recovery")
            Assert.Equal(9, codesLeft);
        Assert.True(await PasswordSignsInAsync(session.Email, NewPassword));
        Assert.False(await PasswordSignsInAsync(session.Email, TestHarness.Password));
        Assert.Equal(HttpStatusCode.Unauthorized, await RefreshStatusAsync(session, session.Tokens.RefreshToken));
    }

    // A refused outcome's charge commits even when the acknowledgement is lost.
    [Fact]
    public async Task AWrongCode_WhoseCommitAcknowledgementIsLost_StaysCharged_AndChangesNothingElse()
    {
        var (session, _) = await PasswordSessionAsync("totp");
        var before = await PasswordStateAsync(session);
        Assert.Equal((0, 0), (before.AccessFailed, before.DailyFailures));
        Factory.CommitFault.ArmOnce();

        var response = await ChangePasswordAsync(session.Client, TestHarness.Password, NewPassword, WrongCode(session.Factor!));
        var commits = Factory.CommitFault.Commits;
        var after = await PasswordStateAsync(session);

        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        Assert.Equal(1, commits);
        Assert.Equal(before with { AccessFailed = 1, DailyFailures = 1 }, after);
        Assert.True(await PasswordSignsInAsync(session.Email, TestHarness.Password));
        Assert.Equal(HttpStatusCode.OK, await RefreshStatusAsync(session, session.Tokens.RefreshToken));
    }
}
