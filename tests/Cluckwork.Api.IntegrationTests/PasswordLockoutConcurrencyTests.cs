using System.Data.Common;
using System.IdentityModel.Tokens.Jwt;
using System.Net;
using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Application.Common;
using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Access.Users;
using Cluckwork.Domain.Common;
using Cluckwork.Infrastructure.Modules.Access.Identity;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Serilog.Core;
using Serilog.Events;

namespace Cluckwork.Api.IntegrationTests;

public sealed class PasswordLockoutConcurrencyFactory : CluckworkWebApplicationFactory
{
    public TrackedPasswordHasher Hasher { get; } = new();
    public BeforeCommandHook BeforeCommand { get; } = new();
    public UserUpdateCounterInterceptor UserUpdates { get; } = new();
    public TransientCommitFaultInterceptor CommitFault { get; } = new();
    public SecurityEventLoggingFactory.CollectingSink Sink { get; } = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureTestServices(services =>
        {
            services.AddSingleton<IPasswordHasher<ApplicationUser>>(Hasher);
            services.AddSingleton<ILogEventSink>(Sink);
            services.AddDbContext<AppDbContext>((_, options) =>
                options.AddInterceptors(BeforeCommand, UserUpdates, CommitFault));
        });
    }
}

public sealed class UserUpdateCounterInterceptor : DbCommandInterceptor
{
    private int _count;

    public int Count => Volatile.Read(ref _count);

    public void Reset() => Interlocked.Exchange(ref _count, 0);

    private void CountIfUserUpdate(DbCommand command)
    {
        if (command.CommandText.Contains("UPDATE \"AspNetUsers\"", StringComparison.Ordinal))
            Interlocked.Increment(ref _count);
    }

    public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(
        DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result,
        CancellationToken cancellationToken = default)
    {
        CountIfUserUpdate(command);
        return base.ReaderExecutingAsync(command, eventData, result, cancellationToken);
    }

    public override ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(
        DbCommand command, CommandEventData eventData, InterceptionResult<int> result,
        CancellationToken cancellationToken = default)
    {
        CountIfUserUpdate(command);
        return base.NonQueryExecutingAsync(command, eventData, result, cancellationToken);
    }
}

public sealed class TrackedPasswordHasher : IPasswordHasher<ApplicationUser>
{
    private readonly PasswordHasher<ApplicationUser> _inner = new();
    private Guid? _targetUserId;
    private int _overlapDelayMs;
    private int _inFlight;
    private int _maxConcurrent;
    private int _unlockedVerifications;
    private int _lockedTimingVerifications;
    private int _holdArmed;
    private TaskCompletionSource _holdEntered = NewSignal();
    private ManualResetEventSlim _holdRelease = new(initialState: true);
    private Action? _onVerify;

    public int UnlockedVerifications => Volatile.Read(ref _unlockedVerifications);
    public int LockedTimingVerifications => Volatile.Read(ref _lockedTimingVerifications);
    public int MaxConcurrent => Volatile.Read(ref _maxConcurrent);

    public void BeginTracking(Guid targetUserId, int overlapDelayMs = 0)
    {
        _targetUserId = targetUserId;
        _overlapDelayMs = overlapDelayMs;
        Interlocked.Exchange(ref _inFlight, 0);
        Interlocked.Exchange(ref _maxConcurrent, 0);
        Interlocked.Exchange(ref _unlockedVerifications, 0);
        Interlocked.Exchange(ref _lockedTimingVerifications, 0);
        Interlocked.Exchange(ref _holdArmed, 0);
        _holdRelease.Set();
        _onVerify = null;
    }

    public void ArmHoldOnNext(Guid targetUserId)
    {
        BeginTracking(targetUserId);
        _holdEntered = NewSignal();
        _holdRelease = new ManualResetEventSlim(initialState: false);
        Interlocked.Exchange(ref _holdArmed, 1);
    }

    public Task WaitUntilHoldEnteredAsync(CancellationToken ct) => _holdEntered.Task.WaitAsync(ct);

    public void ReleaseHold() => _holdRelease.Set();

    public void ArmCallbackOnNext(Guid targetUserId, Action callback)
    {
        BeginTracking(targetUserId);
        _onVerify = callback;
    }

    public void Reset()
    {
        _targetUserId = null;
        _overlapDelayMs = 0;
        Interlocked.Exchange(ref _holdArmed, 0);
        _holdRelease.Set();
        _onVerify = null;
    }

    public string HashPassword(ApplicationUser user, string password) =>
        _inner.HashPassword(user, password);

    public PasswordVerificationResult VerifyHashedPassword(
        ApplicationUser user, string hashedPassword, string providedPassword)
    {
        if (_targetUserId is not { } target || user.Id != target)
            return _inner.VerifyHashedPassword(user, hashedPassword, providedPassword);

        var active = Interlocked.Increment(ref _inFlight);
        UpdateMax(ref _maxConcurrent, active);
        try
        {
            if (user.LockoutEnd is null)
                Interlocked.Increment(ref _unlockedVerifications);
            else
                Interlocked.Increment(ref _lockedTimingVerifications);

            if (Interlocked.Exchange(ref _onVerify, null) is { } callback)
                callback();

            if (Interlocked.CompareExchange(ref _holdArmed, 0, 1) == 1)
            {
                _holdEntered.TrySetResult();
                _holdRelease.Wait(TimeSpan.FromSeconds(15));
            }
            else if (_overlapDelayMs > 0)
            {
                Thread.Sleep(_overlapDelayMs);
            }

            return _inner.VerifyHashedPassword(user, hashedPassword, providedPassword);
        }
        finally
        {
            Interlocked.Decrement(ref _inFlight);
        }
    }

    private static void UpdateMax(ref int target, int candidate)
    {
        while (true)
        {
            var current = Volatile.Read(ref target);
            if (candidate <= current)
                return;
            if (Interlocked.CompareExchange(ref target, candidate, current) == current)
                return;
        }
    }

    private static TaskCompletionSource NewSignal() =>
        new(TaskCreationOptions.RunContinuationsAsynchronously);
}

// #1626: per-account lockout admission and password verification serialize
// through PasswordVerificationGate (outside DB) + short UserRowLock write
// transactions across login, step-up, and change-password.
public sealed class PasswordLockoutConcurrencyTests(PasswordLockoutConcurrencyFactory factory)
    : IClassFixture<PasswordLockoutConcurrencyFactory>, IDisposable
{
    private const int BurstSize = 8;
    private const int LockoutThreshold = 5;

    public void Dispose()
    {
        factory.BeforeCommand.Disarm();
        factory.CommitFault.Disarm();
        factory.Hasher.Reset();
    }

    private static string WrongPassword() => $"Wrong!{Guid.NewGuid():N}";
    private static string NewPassword() => $"New!Aa1{Guid.NewGuid():N}";

    private async Task<(Guid AccountId, Guid UserId, string Email, string FarmCode)> SeedUserAsync()
    {
        var email = $"lockrace-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(email);
        var farmCode = await factory.FarmCodeForAsync(email);
        var userId = await factory.WithTenantScopeAsync(accountId,
            db => db.Users.Where(u => u.Email == email).Select(u => u.Id).SingleAsync());
        return (accountId, userId, email, farmCode);
    }

    private Task<(int AccessFailed, DateTimeOffset? LockoutEnd)> LockoutStateAsync(Guid accountId, Guid userId) =>
        factory.WithTenantScopeAsync(accountId, async db =>
        {
            var row = await db.Users.AsNoTracking()
                .Where(u => u.Id == userId)
                .Select(u => new { u.AccessFailedCount, u.LockoutEnd })
                .SingleAsync();
            return (row.AccessFailedCount, row.LockoutEnd);
        });

    private Task SetFailedCountAsync(Guid accountId, Guid userId, int count) =>
        factory.WithTenantScopeAsync(accountId, db =>
            db.Users.Where(u => u.Id == userId)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(u => u.AccessFailedCount, count)
                    .SetProperty(u => u.LockoutEnd, (DateTimeOffset?)null)));

    private int CountEvents(string name) => factory.Sink.Events.Count(e =>
        e.Properties.TryGetValue("SecurityEvent", out var value)
        && value is ScalarValue { Value: string s } && s == name);

    private List<LogEvent> LockedOutEventsFor(Guid userId) =>
        [.. factory.Sink.Events.Where(e =>
            e.Properties.TryGetValue("SecurityEvent", out var ev)
            && ev is ScalarValue { Value: string s } && s == SecurityEvents.AccountLockedOut
            && e.Properties.TryGetValue("UserId", out var id)
            && id.ToString().Contains(userId.ToString(), StringComparison.OrdinalIgnoreCase))];

    private async Task AssertBurstLockedOnceAsync(Guid accountId, Guid userId)
    {
        Assert.Equal(LockoutThreshold, factory.Hasher.UnlockedVerifications);
        Assert.Equal(BurstSize - LockoutThreshold, factory.Hasher.LockedTimingVerifications);
        Assert.Equal(1, factory.Hasher.MaxConcurrent);
        Assert.Equal(LockoutThreshold, factory.UserUpdates.Count);
        var (failed, lockoutEnd) = await LockoutStateAsync(accountId, userId);
        Assert.Equal(0, failed);
        Assert.NotNull(lockoutEnd);
        Assert.Single(LockedOutEventsFor(userId));
        Assert.Equal(BurstSize, CountEvents(SecurityEvents.LoginFailed));
    }

    private async Task<(HttpResponseMessage FifthWrong, HttpResponseMessage RacingCorrect)> RunRacingLockoutPairAsync(
        Guid accountId, Guid userId,
        Func<Task<HttpResponseMessage>> sendFifthWrong,
        Func<Task<HttpResponseMessage>> sendRacingCorrect)
    {
        await SetFailedCountAsync(accountId, userId, LockoutThreshold - 1);
        factory.Sink.Events.Clear();
        factory.Hasher.ArmHoldOnNext(userId);

        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(15));
        var fifthWrongTask = sendFifthWrong();
        await factory.Hasher.WaitUntilHoldEnteredAsync(timeout.Token);

        var racingCorrectTask = sendRacingCorrect();
        try
        {
            Assert.NotSame(racingCorrectTask, await Task.WhenAny(racingCorrectTask, Task.Delay(150)));
            Assert.Equal(1, factory.Hasher.UnlockedVerifications);
            Assert.Equal(1, factory.Hasher.MaxConcurrent);
        }
        finally
        {
            factory.Hasher.ReleaseHold();
        }

        return (await fifthWrongTask, await racingCorrectTask);
    }

    [Fact]
    public async Task EightConcurrentWrongPasswords_AtLogin_VerifyFive_Serialize_AndLockOnce()
    {
        var (accountId, userId, email, farmCode) = await SeedUserAsync();
        factory.Sink.Events.Clear();
        factory.UserUpdates.Reset();
        factory.Hasher.BeginTracking(userId, overlapDelayMs: 30);

        var responses = await Task.WhenAll(Enumerable.Range(0, BurstSize).Select(_ =>
            factory.CreateClient().PostAsJsonAsync("/api/v1/auth/login",
                new { farmCode, email, password = WrongPassword() })));

        Assert.All(responses, r => Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode));
        await AssertBurstLockedOnceAsync(accountId, userId);
    }

    [Fact]
    public async Task EightConcurrentWrongPasswords_AtStepUp_VerifyFive_Serialize_AndLockOnce()
    {
        var (accountId, userId, email, _) = await SeedUserAsync();
        var token = await factory.LoginForAccessTokenAsync(email);
        factory.Sink.Events.Clear();
        factory.UserUpdates.Reset();
        factory.Hasher.BeginTracking(userId, overlapDelayMs: 30);

        var responses = await Task.WhenAll(Enumerable.Range(0, BurstSize).Select(_ =>
            factory.CreateAuthedClient(token).PostAsJsonAsync("/api/v1/auth/step-up",
                new { password = WrongPassword() })));

        foreach (var response in responses)
        {
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            Assert.Equal("Users.CurrentPasswordIncorrect", (await response.Content.ReadFromJsonAsync<ProblemDetails>())?.Title);
        }
        await AssertBurstLockedOnceAsync(accountId, userId);
    }

    [Fact]
    public async Task EightConcurrentWrongPasswords_AtChangePassword_VerifyFive_Serialize_AndLockOnce()
    {
        var (accountId, userId, email, _) = await SeedUserAsync();
        var token = await factory.LoginForAccessTokenAsync(email);
        factory.Sink.Events.Clear();
        factory.UserUpdates.Reset();
        factory.Hasher.BeginTracking(userId, overlapDelayMs: 30);

        var responses = await Task.WhenAll(Enumerable.Range(0, BurstSize).Select(_ =>
            factory.CreateAuthedClient(token).PostAsJsonAsync("/api/v1/auth/change-password",
                new { currentPassword = WrongPassword(), newPassword = NewPassword() })));

        foreach (var response in responses)
        {
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            Assert.Equal("Users.CurrentPasswordIncorrect", (await response.Content.ReadFromJsonAsync<ProblemDetails>())?.Title);
        }
        await AssertBurstLockedOnceAsync(accountId, userId);
    }

    // Proves login, step-up, and change-password all map to the exact same
    // PasswordVerificationGate key for one user so mixed-route bursts
    // serialize and never verify past the 5-attempt threshold.
    [Fact]
    public async Task EightConcurrentWrongPasswords_AcrossLoginStepUpAndChangePassword_VerifyFive_Serialize_AndLockOnce()
    {
        var (accountId, userId, email, farmCode) = await SeedUserAsync();
        var token = await factory.LoginForAccessTokenAsync(email);
        factory.Sink.Events.Clear();
        factory.UserUpdates.Reset();
        factory.Hasher.BeginTracking(userId, overlapDelayMs: 35);

        var loginTasks = Enumerable.Range(0, 3).Select(_ =>
            factory.CreateClient().PostAsJsonAsync("/api/v1/auth/login",
                new { farmCode, email, password = WrongPassword() }));
        var stepUpTasks = Enumerable.Range(0, 3).Select(_ =>
            factory.CreateAuthedClient(token).PostAsJsonAsync("/api/v1/auth/step-up",
                new { password = WrongPassword() }));
        var changeTasks = Enumerable.Range(0, 2).Select(_ =>
            factory.CreateAuthedClient(token).PostAsJsonAsync("/api/v1/auth/change-password",
                new { currentPassword = WrongPassword(), newPassword = NewPassword() }));

        var all = await Task.WhenAll(loginTasks.Concat(stepUpTasks).Concat(changeTasks));

        Assert.All(all.Take(3), r => Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode));
        foreach (var response in all.Skip(3))
        {
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            Assert.Equal("Users.CurrentPasswordIncorrect", (await response.Content.ReadFromJsonAsync<ProblemDetails>())?.Title);
        }
        await AssertBurstLockedOnceAsync(accountId, userId);
    }

    [Fact]
    public async Task RacingCorrectPassword_DuringLockingAttempt_AtLogin_IsRefusedWithoutMinting()
    {
        var (accountId, userId, email, farmCode) = await SeedUserAsync();
        var (fifthWrong, racingCorrect) = await RunRacingLockoutPairAsync(
            accountId, userId,
            () => factory.CreateClient().PostAsJsonAsync("/api/v1/auth/login",
                new { farmCode, email, password = WrongPassword() }),
            () => factory.CreateClient().PostAsJsonAsync("/api/v1/auth/login",
                new { farmCode, email, password = TestHarness.Password }));

        Assert.Equal(HttpStatusCode.Unauthorized, fifthWrong.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, racingCorrect.StatusCode);
        Assert.False(racingCorrect.Headers.Contains("Set-Cookie"));
        Assert.Equal(0, await factory.WithTenantScopeAsync(accountId,
            db => db.RefreshTokens.CountAsync(t => t.UserId == userId)));
        var (failed, lockoutEnd) = await LockoutStateAsync(accountId, userId);
        Assert.Equal(0, failed);
        Assert.NotNull(lockoutEnd);
        Assert.Single(LockedOutEventsFor(userId));
    }

    [Fact]
    public async Task RacingCorrectPassword_DuringLockingAttempt_AtStepUp_IsRefusedWithoutMinting()
    {
        var (accountId, userId, email, _) = await SeedUserAsync();
        var token = await factory.LoginForAccessTokenAsync(email);
        var (fifthWrong, racingCorrect) = await RunRacingLockoutPairAsync(
            accountId, userId,
            () => factory.CreateAuthedClient(token).PostAsJsonAsync("/api/v1/auth/step-up",
                new { password = WrongPassword() }),
            () => factory.CreateAuthedClient(token).PostAsJsonAsync("/api/v1/auth/step-up",
                new { password = TestHarness.Password }));

        Assert.Equal(HttpStatusCode.BadRequest, fifthWrong.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, racingCorrect.StatusCode);
        Assert.Equal("Users.CurrentPasswordIncorrect", (await racingCorrect.Content.ReadFromJsonAsync<ProblemDetails>())?.Title);
        var (failed, lockoutEnd) = await LockoutStateAsync(accountId, userId);
        Assert.Equal(0, failed);
        Assert.NotNull(lockoutEnd);
        Assert.Single(LockedOutEventsFor(userId));
    }

    [Fact]
    public async Task RacingCorrectPassword_DuringLockingAttempt_AtChangePassword_IsRefusedWithoutChanging()
    {
        var (accountId, userId, email, _) = await SeedUserAsync();
        var token = await factory.LoginForAccessTokenAsync(email);
        var candidateNew = NewPassword();
        var (fifthWrong, racingCorrect) = await RunRacingLockoutPairAsync(
            accountId, userId,
            () => factory.CreateAuthedClient(token).PostAsJsonAsync("/api/v1/auth/change-password",
                new { currentPassword = WrongPassword(), newPassword = NewPassword() }),
            () => factory.CreateAuthedClient(token).PostAsJsonAsync("/api/v1/auth/change-password",
                new { currentPassword = TestHarness.Password, newPassword = candidateNew }));

        Assert.Equal(HttpStatusCode.BadRequest, fifthWrong.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, racingCorrect.StatusCode);
        Assert.Equal("Users.CurrentPasswordIncorrect", (await racingCorrect.Content.ReadFromJsonAsync<ProblemDetails>())?.Title);
        var (failed, lockoutEnd) = await LockoutStateAsync(accountId, userId);
        Assert.Equal(0, failed);
        Assert.NotNull(lockoutEnd);
        Assert.Single(LockedOutEventsFor(userId));

        await SetFailedCountAsync(accountId, userId, 0);
        factory.Hasher.Reset();
        Assert.Equal(HttpStatusCode.Unauthorized, (await factory.TryLoginAsync(email, candidateNew)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await factory.TryLoginAsync(email, TestHarness.Password)).StatusCode);
    }

    [Fact]
    public async Task CancelledWrongPassword_AtLoginStepUpAndChangePassword_StillCommitsLockoutCharge()
    {
        var (accountId, userId, email, _) = await SeedUserAsync();

        // Login cancelled during PBKDF2 verification.
        using (var cancelLogin = new CancellationTokenSource())
        using (var scope = factory.Services.CreateScope())
        {
            factory.Hasher.ArmCallbackOnNext(userId, cancelLogin.Cancel);
            var auth = scope.ServiceProvider.GetRequiredService<ISessionAuthenticationService>();
            Result<LoginStep>? login = null;
            var caught = await Record.ExceptionAsync(async () =>
                login = await auth.LoginAsync(accountId, email, WrongPassword(), cancelLogin.Token));
            Assert.Null(caught);
            Assert.True(cancelLogin.IsCancellationRequested);
            Assert.True(login!.IsFailure);
        }
        Assert.Equal(1, (await LockoutStateAsync(accountId, userId)).AccessFailed);

        // Step-up cancelled during PBKDF2 verification.
        using (var cancelStepUp = new CancellationTokenSource())
        using (var scope = factory.Services.CreateScope())
        {
            scope.ResolveTenantAndActor(accountId, userId, email);
            factory.Hasher.ArmCallbackOnNext(userId, cancelStepUp.Cancel);
            var stepUp = scope.ServiceProvider.GetRequiredService<IStepUpGrantService>();
            Result<StepUpGrant>? issued = null;
            var caught = await Record.ExceptionAsync(async () =>
                issued = await stepUp.IssueAsync(accountId, userId, WrongPassword(), code: null, passkey: null, cancelStepUp.Token));
            Assert.Null(caught);
            Assert.True(cancelStepUp.IsCancellationRequested);
            Assert.True(issued!.IsFailure);
        }
        Assert.Equal(2, (await LockoutStateAsync(accountId, userId)).AccessFailed);

        // Change-password cancelled during PBKDF2 verification.
        using (var cancelChange = new CancellationTokenSource())
        using (var scope = factory.Services.CreateScope())
        {
            scope.ResolveTenantAndActor(accountId, userId, email);
            factory.Hasher.ArmCallbackOnNext(userId, cancelChange.Cancel);
            var passwords = scope.ServiceProvider.GetRequiredService<IPasswordChangeService>();
            Result<TokenPair>? changed = null;
            var caught = await Record.ExceptionAsync(async () =>
                changed = await passwords.ChangeOwnPasswordAsync(
                    accountId, userId, WrongPassword(), NewPassword(), code: null, passkey: null, cancelChange.Token));
            Assert.Null(caught);
            Assert.True(cancelChange.IsCancellationRequested);
            Assert.True(changed!.IsFailure);
        }
        Assert.Equal(3, (await LockoutStateAsync(accountId, userId)).AccessFailed);
    }

    // Proves a concurrent disable landing during PBKDF2 leaves lockout
    // untouched (guarded by both IsBindingIntactAsync and
    // AccountLockout.RecordFailedAccessAsync).
    [Fact]
    public async Task ConcurrentDisableDuringPbkdf2_StopsWrongPasswordLockoutCharge()
    {
        var (accountId, userId, email, farmCode) = await SeedUserAsync();
        factory.BeforeCommand.Arm("FOR NO KEY UPDATE", () =>
            factory.WithTenantScopeAsync(accountId, db =>
                db.Users.Where(u => u.Id == userId)
                    .ExecuteUpdateAsync(s => s
                        .SetProperty(u => u.DisabledAt, DateTimeOffset.UtcNow)
                        .SetProperty(u => u.CredentialEpoch, u => u.CredentialEpoch + 1))));

        var response = await factory.CreateClient().PostAsJsonAsync(
            "/api/v1/auth/login", new { farmCode, email, password = WrongPassword() });

        Assert.True(factory.BeforeCommand.Fired, "concurrent disable never landed before UserRowLock");
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        var (failed, lockoutEnd) = await LockoutStateAsync(accountId, userId);
        Assert.Equal(0, failed);
        Assert.Null(lockoutEnd);
    }

    // Proves IsBindingIntactAsync stops a wrong-password charge when a
    // concurrent CredentialEpoch bump (such as an admin password reset, without
    // disabling or locking the row) lands between PBKDF2 and UserRowLock.
    [Fact]
    public async Task ConcurrentEpochBumpDuringPbkdf2_StopsWrongPasswordLockoutCharge()
    {
        var (accountId, userId, email, farmCode) = await SeedUserAsync();
        factory.BeforeCommand.Arm("FOR NO KEY UPDATE", () =>
            factory.WithTenantScopeAsync(accountId, db =>
                db.Users.Where(u => u.Id == userId)
                    .ExecuteUpdateAsync(s => s
                        .SetProperty(u => u.CredentialEpoch, u => u.CredentialEpoch + 1)
                        .SetProperty(u => u.SecurityStamp, Guid.NewGuid().ToString("N"))
                        .SetProperty(u => u.ConcurrencyStamp, Guid.NewGuid().ToString()))));

        var response = await factory.CreateClient().PostAsJsonAsync(
            "/api/v1/auth/login", new { farmCode, email, password = WrongPassword() });

        Assert.True(factory.BeforeCommand.Fired, "concurrent epoch bump never landed before UserRowLock");
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        var (failed, lockoutEnd) = await LockoutStateAsync(accountId, userId);
        Assert.Equal(0, failed);
        Assert.Null(lockoutEnd);
    }

    private async Task<(Guid AccountId, Guid OwnerId, Guid UserId, string OwnerEmail, string OldEmail, string NewEmail, string Token)>
        SeedEmailChangeTargetAsync()
    {
        var ownerEmail = $"owner-{Guid.NewGuid():N}@test.local";
        var oldEmail = $"old-{Guid.NewGuid():N}@test.local";
        var newEmail = $"new-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(ownerEmail);
        await factory.SeedUserAsync(accountId, oldEmail, "Manager");
        var (ownerId, userId) = await factory.WithTenantScopeAsync(accountId, async db => (
            await db.Users.Where(u => u.Email == ownerEmail).Select(u => u.Id).SingleAsync(),
            await db.Users.Where(u => u.Email == oldEmail).Select(u => u.Id).SingleAsync()));
        var token = await factory.LoginForAccessTokenAsync(oldEmail);
        return (accountId, ownerId, userId, ownerEmail, oldEmail, newEmail, token);
    }

    private async Task ChangeEmailAsync(Guid accountId, Guid ownerId, string ownerEmail, Guid userId, string newEmail)
    {
        using var scope = factory.Services.CreateScope();
        scope.ResolveTenantAndActor(accountId, ownerId, ownerEmail);
        var changed = await scope.ServiceProvider.GetRequiredService<IUserAdministrationService>()
            .ChangeUserEmailAsync(accountId, userId, newEmail, ownerId);
        Assert.True(changed.IsSuccess, $"Email change failed: {changed.Error}");
    }

    // #1626: when OwnerEmailChange commits after step-up's pre-gate binding
    // read, step-up refuses on the dummy-PBKDF2 path instead of verifying the
    // post-change row concurrently with a new-email login past threshold.
    [Fact]
    public async Task EmailChangedWhileOldKeyQueued_MixedStepUpAndNewEmailLogin_KeepsOneUnlockedVerification()
    {
        var (accountId, ownerId, userId, ownerEmail, oldEmail, newEmail, token) = await SeedEmailChangeTargetAsync();
        await SetFailedCountAsync(accountId, userId, LockoutThreshold - 1);
        var farmCode = await factory.FarmCodeForAsync(oldEmail);

        Task<HttpResponseMessage>? loginTask = null;
        factory.BeforeCommand.Arm("a.\"PasswordHash\"", async () =>
        {
            await ChangeEmailAsync(accountId, ownerId, ownerEmail, userId, newEmail);
            factory.Hasher.ArmHoldOnNext(userId);
            loginTask = factory.CreateClient().PostAsJsonAsync(
                "/api/v1/auth/login", new { farmCode, email = newEmail, password = WrongPassword() });
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            await factory.Hasher.WaitUntilHoldEnteredAsync(timeout.Token);
        });

        HttpResponseMessage stepUpResponse;
        HttpResponseMessage loginResponse;
        try
        {
            stepUpResponse = await factory.CreateAuthedClient(token)
                .PostAsJsonAsync("/api/v1/auth/step-up", new { password = WrongPassword() })
                .WaitAsync(TimeSpan.FromSeconds(10));
        }
        finally
        {
            factory.Hasher.ReleaseHold();
        }

        Assert.NotNull(loginTask);
        loginResponse = await loginTask.WaitAsync(TimeSpan.FromSeconds(10));

        Assert.True(factory.BeforeCommand.Fired);
        Assert.Equal(HttpStatusCode.BadRequest, stepUpResponse.StatusCode);
        Assert.Equal("Users.CurrentPasswordIncorrect", (await stepUpResponse.Content.ReadFromJsonAsync<ProblemDetails>())?.Title);
        Assert.Equal(HttpStatusCode.Unauthorized, loginResponse.StatusCode);
        Assert.Equal(1, factory.Hasher.MaxConcurrent);
        Assert.Equal(1, factory.Hasher.UnlockedVerifications);
        var (_, lockoutEnd) = await LockoutStateAsync(accountId, userId);
        Assert.NotNull(lockoutEnd);
    }

    // #1626: a queued correct-password step-up whose pre-gate (NormalizedEmail,
    // CredentialEpoch) binding is superseded by OwnerEmailChange before gate
    // entry is refused and issues no step-up grant.
    [Fact]
    public async Task EmailChangedBeforeGateEntry_RefusesQueuedCorrectPasswordStepUp()
    {
        var (accountId, ownerId, userId, ownerEmail, _, newEmail, token) = await SeedEmailChangeTargetAsync();
        factory.BeforeCommand.Arm("a.\"PasswordHash\"", () =>
            ChangeEmailAsync(accountId, ownerId, ownerEmail, userId, newEmail));

        var response = await factory.CreateAuthedClient(token)
            .PostAsJsonAsync("/api/v1/auth/step-up", new { password = TestHarness.Password });

        Assert.True(factory.BeforeCommand.Fired);
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("Users.CurrentPasswordIncorrect", (await response.Content.ReadFromJsonAsync<ProblemDetails>())?.Title);
        Assert.False((await TestHarness.ReadProblemAsync(response)).TryGetProperty("token", out _));
    }

    // #1626: a queued correct-password change-password whose pre-gate
    // (NormalizedEmail, CredentialEpoch) binding is superseded by
    // OwnerEmailChange before gate entry is refused and leaves password intact.
    [Fact]
    public async Task EmailChangedBeforeGateEntry_RefusesQueuedCorrectPasswordChangePassword()
    {
        var (accountId, ownerId, userId, ownerEmail, _, newEmail, token) = await SeedEmailChangeTargetAsync();
        var candidateNew = NewPassword();
        factory.BeforeCommand.Arm("a.\"PasswordHash\"", () =>
            ChangeEmailAsync(accountId, ownerId, ownerEmail, userId, newEmail));

        var response = await factory.CreateAuthedClient(token)
            .PostAsJsonAsync("/api/v1/auth/change-password",
                new { currentPassword = TestHarness.Password, newPassword = candidateNew });

        Assert.True(factory.BeforeCommand.Fired);
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("Users.CurrentPasswordIncorrect", (await response.Content.ReadFromJsonAsync<ProblemDetails>())?.Title);
        Assert.Equal(HttpStatusCode.Unauthorized, (await factory.TryLoginAsync(newEmail, candidateNew)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await factory.TryLoginAsync(newEmail, TestHarness.Password)).StatusCode);
    }

    // #1626: pre-gate re-check compares only (NormalizedEmail, CredentialEpoch),
    // never SecurityStamp, so an earlier queued request's weak-hash rehash
    // (which rotates SecurityStamp without bumping CredentialEpoch) does not
    // refuse a valid queued step-up.
    [Fact]
    public async Task SecurityStampRotationWithoutEpochBumpBeforeGateEntry_AllowsQueuedStepUp()
    {
        var (accountId, userId, email, _) = await SeedUserAsync();
        var token = await factory.LoginForAccessTokenAsync(email);
        factory.BeforeCommand.Arm("a.\"PasswordHash\"", () =>
            factory.WithTenantScopeAsync(accountId, db =>
                db.Users.Where(u => u.Id == userId)
                    .ExecuteUpdateAsync(s => s
                        .SetProperty(u => u.SecurityStamp, Guid.NewGuid().ToString("N"))
                        .SetProperty(u => u.ConcurrencyStamp, Guid.NewGuid().ToString()))));

        var response = await factory.CreateAuthedClient(token)
            .PostAsJsonAsync("/api/v1/auth/step-up", new { password = TestHarness.Password });

        Assert.True(factory.BeforeCommand.Fired);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    // #1626: per-(accountId, discriminator) gate keys prevent cross-farm
    // coupling: an anonymous missing-email hold in Farm A never blocks a
    // correct login in Farm B, even for the exact same email address.
    [Fact]
    public async Task MissingEmailInFarmA_NeverBlocksCorrectLoginInFarmB_EvenWithIdenticalEmail()
    {
        var farmAEmail = $"owner-a-{Guid.NewGuid():N}@test.local";
        var farmBEmail = $"shared-{Guid.NewGuid():N}@test.local";
        await factory.SeedAccountWithUserAsync(farmAEmail);
        await factory.SeedAccountWithUserAsync(farmBEmail);
        var farmACode = await factory.FarmCodeForAsync(farmAEmail);
        var farmBCode = await factory.FarmCodeForAsync(farmBEmail);

        // Missing-email dummy PBKDF2 runs against new ApplicationUser() (Id == Guid.Empty).
        factory.Hasher.ArmHoldOnNext(Guid.Empty);
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(15));
        var farmAMissingLogin = factory.CreateClient().PostAsJsonAsync(
            "/api/v1/auth/login", new { farmCode = farmACode, email = farmBEmail, password = WrongPassword() });
        await factory.Hasher.WaitUntilHoldEnteredAsync(timeout.Token);

        HttpResponseMessage farmBLogin;
        try
        {
            var farmBTask = factory.CreateClient().PostAsJsonAsync(
                "/api/v1/auth/login", new { farmCode = farmBCode, email = farmBEmail, password = TestHarness.Password });
            var completed = await Task.WhenAny(farmBTask, Task.Delay(TimeSpan.FromSeconds(3)));
            Assert.Same(farmBTask, completed);
            farmBLogin = await farmBTask;
        }
        finally
        {
            factory.Hasher.ReleaseHold();
        }

        var farmAResponse = await farmAMissingLogin;
        Assert.Equal(HttpStatusCode.Unauthorized, farmAResponse.StatusCode);
        Assert.Equal(HttpStatusCode.OK, farmBLogin.StatusCode);
    }

    // #1626: when login's commit throws without landing,
    // MintedTokenIsDurableAsync returns false and login refuses instead of
    // delivering a session backed by no refresh row.
    [Fact]
    public async Task ALoginCommit_ThatNeverLands_DeliversNoSession()
    {
        var (accountId, userId, email, _) = await SeedUserAsync();
        using var cancel = new CancellationTokenSource();
        // Cancel during GetRolesAsync (which takes no token) so delivered is
        // built, then CommitAsync(token) aborts BEFORE Postgres commits.
        factory.BeforeCommand.Arm("AspNetUserRoles", () =>
        {
            cancel.Cancel();
            return Task.CompletedTask;
        });

        using var scope = factory.Services.CreateScope();
        var auth = scope.ServiceProvider.GetRequiredService<ISessionAuthenticationService>();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
            auth.LoginAsync(accountId, email, TestHarness.Password, cancel.Token));

        Assert.True(factory.BeforeCommand.Fired, "the pre-commit cancellation never fired");
        Assert.Equal(0, await factory.WithTenantScopeAsync(accountId,
            db => db.RefreshTokens.CountAsync(t => t.UserId == userId)));
    }

    // #1626, #349: Auth.LoginFailed is emitted BEFORE lockout
    // persistence so a commit fault never drops the wrong-password signal.
    [Fact]
    public async Task AWrongPassword_WhoseChargeCommitFaults_StillLogsLoginFailedOnce()
    {
        var (_, _, email, farmCode) = await SeedUserAsync();
        factory.Sink.Events.Clear();
        factory.CommitFault.ArmOnce();

        var response = await factory.CreateClient().PostAsJsonAsync(
            "/api/v1/auth/login", new { farmCode, email, password = WrongPassword() });

        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        Assert.Equal(1, factory.CommitFault.Commits);
        Assert.Equal(1, CountEvents(SecurityEvents.LoginFailed));
    }

    // #1626: guards the explicit AccountId predicate on
    // PasswordVerificationService's email snapshot lookup when two farms
    // share the exact same email address.
    [Fact]
    public async Task OneEmailInTwoFarms_SignsInToTheFarmItsCodeNames()
    {
        var sharedEmail = $"shared-{Guid.NewGuid():N}@test.local";
        var passwordA = $"FarmA!{Guid.NewGuid():N}";
        var passwordB = $"FarmB!{Guid.NewGuid():N}";
        var accountA = await factory.SeedAccountWithUserAsync(sharedEmail);
        var accountB = await factory.SeedAccountWithUserAsync(sharedEmail);
        var hasher = new PasswordHasher<ApplicationUser>();
        await factory.WithTenantScopeAsync(accountA, db =>
            db.Users.Where(u => u.AccountId == accountA && u.Email == sharedEmail)
                .ExecuteUpdateAsync(s => s.SetProperty(u => u.PasswordHash, hasher.HashPassword(new ApplicationUser(), passwordA))));
        await factory.WithTenantScopeAsync(accountB, db =>
            db.Users.Where(u => u.AccountId == accountB && u.Email == sharedEmail)
                .ExecuteUpdateAsync(s => s.SetProperty(u => u.PasswordHash, hasher.HashPassword(new ApplicationUser(), passwordB))));
        var farmCodeA = await factory.WithTenantScopeAsync(accountA,
            db => db.Accounts.IgnoreQueryFilters().Where(a => a.Id == accountA).Select(a => a.Slug).SingleAsync());
        var farmCodeB = await factory.WithTenantScopeAsync(accountB,
            db => db.Accounts.IgnoreQueryFilters().Where(a => a.Id == accountB).Select(a => a.Slug).SingleAsync());

        var loginA = await factory.CreateClient().PostAsJsonAsync(
            "/api/v1/auth/login", new { farmCode = farmCodeA, email = sharedEmail, password = passwordA });
        var loginB = await factory.CreateClient().PostAsJsonAsync(
            "/api/v1/auth/login", new { farmCode = farmCodeB, email = sharedEmail, password = passwordB });

        Assert.Equal(HttpStatusCode.OK, loginA.StatusCode);
        Assert.Equal(HttpStatusCode.OK, loginB.StatusCode);
        var jwtA = new JwtSecurityTokenHandler().ReadJwtToken((await TestHarness.ReadTokensAsync(loginA)).AccessToken);
        var jwtB = new JwtSecurityTokenHandler().ReadJwtToken((await TestHarness.ReadTokensAsync(loginB)).AccessToken);
        Assert.Equal(accountA.ToString(), jwtA.Claims.Single(c => c.Type == "account_id").Value);
        Assert.Equal(accountB.ToString(), jwtB.Claims.Single(c => c.Type == "account_id").Value);
    }
}
