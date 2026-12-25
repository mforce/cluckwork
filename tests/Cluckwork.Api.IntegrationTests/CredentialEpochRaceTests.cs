using Cluckwork.Application.Modules.Access.Users;
using Cluckwork.Infrastructure.Modules.Access.Identity;
using System.Data.Common;
using System.Net;
using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;

namespace Cluckwork.Api.IntegrationTests;

public sealed class CredentialEpochRaceFactory : CluckworkWebApplicationFactory
{
    public EpochReplayBarrierInterceptor Barrier { get; } = new();
    public CredentialResetBarrierInterceptor CredentialResetBarrier { get; } = new();
    public CountingPasswordHasher Hasher { get; } = new();
    public BeforeCommandHook BeforeCommand { get; } = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.UseSetting("Jwt:RefreshReuseGraceSeconds", "0");
        builder.ConfigureTestServices(services =>
        {
            services.AddSingleton<IPasswordHasher<ApplicationUser>>(Hasher);
            services.AddDbContext<AppDbContext>((_, options) =>
                options.AddInterceptors(Barrier, CredentialResetBarrier, BeforeCommand));
        });
    }
}

// Pauses the successful-password failed-count reset immediately before its
// UPDATE executes under UserRowLock (#1626). A concurrent password reset then
// queues behind UserRowLock until login or step-up commits with the old epoch
// and security stamp, after which the rotation immediately supersedes the
// minted session or grant.
public sealed class CredentialResetBarrierInterceptor : DbCommandInterceptor
{
    private TaskCompletionSource _reached = NewSignal();
    private TaskCompletionSource _release = NewSignal();
    private int _armed;

    public void Arm()
    {
        _reached = NewSignal();
        _release = NewSignal();
        Interlocked.Exchange(ref _armed, 1);
    }

    public Task WaitUntilReachedAsync(CancellationToken ct) => _reached.Task.WaitAsync(ct);

    public void Release() => _release.TrySetResult();

    public override async ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(
        DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result,
        CancellationToken cancellationToken = default)
    {
        if (command.CommandText.Contains("UPDATE \"AspNetUsers\"", StringComparison.OrdinalIgnoreCase)
            && command.CommandText.Contains("AccessFailedCount", StringComparison.Ordinal)
            && Interlocked.CompareExchange(ref _armed, 0, 1) == 1)
        {
            _reached.TrySetResult();
            await _release.Task.WaitAsync(cancellationToken);
        }

        return result;
    }

    private static TaskCompletionSource NewSignal() =>
        new(TaskCreationOptions.RunContinuationsAsynchronously);
}

// Pauses the replay-family UPDATE immediately before PostgreSQL executes it.
// By then RefreshAsync has loaded the user and accepted the presented epoch,
// which gives the test a deterministic window to bump the epoch and mint the
// replacement family before releasing the stale request.
public sealed class EpochReplayBarrierInterceptor : DbCommandInterceptor
{
    private TaskCompletionSource _reached = NewSignal();
    private TaskCompletionSource _release = NewSignal();
    private int _armed;

    public void Arm()
    {
        _reached = NewSignal();
        _release = NewSignal();
        Interlocked.Exchange(ref _armed, 1);
    }

    public Task WaitUntilReachedAsync(CancellationToken ct) => _reached.Task.WaitAsync(ct);

    public void Release() => _release.TrySetResult();

    public override async ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(
        DbCommand command, CommandEventData eventData, InterceptionResult<int> result,
        CancellationToken cancellationToken = default)
    {
        await WaitIfArmedAsync(command, cancellationToken);

        return result;
    }

    public override async ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(
        DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result,
        CancellationToken cancellationToken = default)
    {
        await WaitIfArmedAsync(command, cancellationToken);
        return result;
    }

    private async Task WaitIfArmedAsync(DbCommand command, CancellationToken cancellationToken)
    {
        if (!command.CommandText.Contains("UPDATE refresh_tokens", StringComparison.OrdinalIgnoreCase)
            || !command.CommandText.Contains("RevokedAt", StringComparison.Ordinal)
            || Interlocked.CompareExchange(ref _armed, 0, 1) != 1)
            return;

        _reached.TrySetResult();
        await _release.Task.WaitAsync(cancellationToken);
    }

    private static TaskCompletionSource NewSignal() =>
        new(TaskCreationOptions.RunContinuationsAsynchronously);
}

public sealed class CredentialEpochRaceTests(CredentialEpochRaceFactory factory)
    : IClassFixture<CredentialEpochRaceFactory>
{
    [Fact]
    public async Task ActiveRefreshThatPassedTheOldEpochCheck_MintsAChildRejectedAfterTheBump()
    {
        var email = $"epoch-race-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(email);
        var active = await factory.LoginAsync(email);

        factory.Barrier.Arm();
        var rotationTask = factory.CreateClient().PostRefreshAsync(active.RefreshToken, expectedAccount: accountId.ToString());
        try
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            await factory.Barrier.WaitUntilReachedAsync(timeout.Token);

            await factory.WithTenantScopeAsync(accountId, async db =>
            {
                var user = await db.Users.SingleAsync(candidate => candidate.Email == email);
                user.CredentialEpoch++;
                await db.SaveChangesAsync();
            });
        }
        finally
        {
            factory.Barrier.Release();
        }

        var rotation = await rotationTask;
        rotation.EnsureSuccessStatusCode();
        var child = await TestHarness.ReadTokensAsync(rotation);

        Assert.Equal(HttpStatusCode.Unauthorized,
            (await factory.CreateClient().PostRefreshAsync(child.RefreshToken, expectedAccount: accountId.ToString())).StatusCode);
    }

    [Fact]
    public async Task ReplayThatPassedTheOldEpochCheck_CannotRevokeTheFreshEpochFamily()
    {
        var email = $"epoch-race-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(email);
        var client = factory.CreateClient(TestHarness.Cookieless(factory));
        var stale = await factory.LoginAsync(email); // P
        var childResponse = await client.PostRefreshAsync(
            stale.RefreshToken, expectedAccount: accountId.ToString()); // P -> C
        childResponse.EnsureSuccessStatusCode();
        var child = await TestHarness.ReadTokensAsync(childResponse);
        var tipResponse = await client.PostRefreshAsync(
            child.RefreshToken, expectedAccount: accountId.ToString()); // C -> D
        tipResponse.EnsureSuccessStatusCode();

        factory.Barrier.Arm();
        var replayTask = client.PostRefreshAsync(stale.RefreshToken, expectedAccount: accountId.ToString());
        TokenPairDto fresh;
        try
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            await factory.Barrier.WaitUntilReachedAsync(timeout.Token);

            await factory.WithTenantScopeAsync(accountId, async db =>
            {
                var user = await db.Users.SingleAsync(candidate => candidate.Email == email);
                user.CredentialEpoch++;
                await db.SaveChangesAsync();
            });
            fresh = await factory.LoginAsync(email);
        }
        finally
        {
            factory.Barrier.Release();
        }

        Assert.Equal(HttpStatusCode.Unauthorized, (await replayTask).StatusCode);
        Assert.Equal(HttpStatusCode.OK,
            (await factory.CreateClient().PostRefreshAsync(fresh.RefreshToken, expectedAccount: accountId.ToString())).StatusCode);
    }

    [Fact]
    public async Task BulkRevokedNoPointerTip_StillTakesTheStrictReplayPath()
    {
        var email = $"bulk-revoked-replay-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(email);
        var stale = await factory.LoginAsync(email);
        await factory.WithTenantScopeAsync(accountId, async db =>
        {
            var staleRow = await db.RefreshTokens.SingleAsync(token =>
                token.AccountId == accountId && token.RevokedAt == null);
            staleRow.RevokedAt = DateTimeOffset.UtcNow;
            staleRow.ConcurrencyStamp = Guid.NewGuid().ToString();
            await db.SaveChangesAsync();
        });

        factory.Barrier.Arm();
        var replayTask = factory.CreateClient().PostRefreshAsync(
            stale.RefreshToken, expectedAccount: accountId.ToString());
        TokenPairDto fresh;
        try
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            await factory.Barrier.WaitUntilReachedAsync(timeout.Token);

            await factory.WithTenantScopeAsync(accountId, async db =>
            {
                var user = await db.Users.SingleAsync(candidate => candidate.Email == email);
                user.CredentialEpoch++;
                await db.SaveChangesAsync();
            });
            fresh = await factory.LoginAsync(email);
        }
        finally
        {
            factory.Barrier.Release();
        }

        Assert.Equal(HttpStatusCode.Unauthorized, (await replayTask).StatusCode);
        Assert.Equal(HttpStatusCode.OK,
            (await factory.CreateClient().PostRefreshAsync(
                fresh.RefreshToken, expectedAccount: accountId.ToString())).StatusCode);
    }

    [Fact]
    public async Task LoginThatVerifiedTheOldPassword_CannotAdoptAConcurrentPasswordReset()
    {
        // Ordering 1: password reset commits after PBKDF2 and before UserRowLock ->
        // IsBindingIntactAsync sees the rotated epoch/stamp and answers 401.
        var emailBefore = $"login-proof-before-{Guid.NewGuid():N}@test.local";
        var rotatedBefore = TemporaryPassword.Generate();
        var accountBefore = await factory.SeedAccountWithUserAsync(emailBefore);
        factory.BeforeCommand.Arm("FOR NO KEY UPDATE", () => RotatePasswordAsync(accountBefore, emailBefore, rotatedBefore));
        Assert.Equal(HttpStatusCode.Unauthorized, (await factory.TryLoginAsync(emailBefore, TestHarness.Password)).StatusCode);
        Assert.True(factory.BeforeCommand.Fired, "the password reset never landed before UserRowLock");
        Assert.Equal(HttpStatusCode.OK, (await factory.TryLoginAsync(emailBefore, rotatedBefore)).StatusCode);

        // Ordering 2: login holds UserRowLock at the failed-count reset; a
        // concurrent password reset queues behind the row lock until login
        // commits with the OLD epoch, then bumps the epoch so the minted
        // session is immediately superseded and never adopts the new epoch.
        var emailDuring = $"login-proof-during-{Guid.NewGuid():N}@test.local";
        var rotatedDuring = TemporaryPassword.Generate();
        var accountDuring = await factory.SeedAccountWithUserAsync(emailDuring);
        await PrimeFailedCountAsync(emailDuring);

        factory.CredentialResetBarrier.Arm();
        var loginTask = factory.TryLoginAsync(emailDuring, TestHarness.Password);
        Task? rotateTask = null;
        try
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            await factory.CredentialResetBarrier.WaitUntilReachedAsync(timeout.Token);

            rotateTask = RotatePasswordAsync(accountDuring, emailDuring, rotatedDuring);
            Assert.NotSame(rotateTask, await Task.WhenAny(rotateTask, Task.Delay(150)));
        }
        finally
        {
            factory.CredentialResetBarrier.Release();
        }

        var loginResponse = await loginTask;
        await rotateTask!;
        Assert.Equal(HttpStatusCode.OK, loginResponse.StatusCode);
        var tokens = await TestHarness.ReadTokensAsync(loginResponse);
        Assert.Equal(HttpStatusCode.Unauthorized,
            (await factory.CreateAuthedClient(tokens.AccessToken).GetAsync("/api/v1/users")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized,
            (await factory.CreateClient(TestHarness.Cookieless(factory))
                .PostRefreshAsync(tokens.RefreshToken, expectedAccount: accountDuring.ToString())).StatusCode);
        Assert.Equal(HttpStatusCode.OK,
            (await factory.TryLoginAsync(emailDuring, rotatedDuring)).StatusCode);
    }

    [Fact]
    public async Task StepUpThatVerifiedTheOldPassword_CannotAdoptAConcurrentPasswordReset()
    {
        // Ordering 1: password reset commits after PBKDF2 and before UserRowLock ->
        // IsBindingIntactAsync sees the rotated epoch/stamp and refuses.
        var emailBefore = $"step-up-proof-before-{Guid.NewGuid():N}@test.local";
        var rotatedBefore = TemporaryPassword.Generate();
        var accountBefore = await factory.SeedAccountWithUserAsync(emailBefore);
        using (var scope = factory.Services.CreateScope())
        {
            scope.ServiceProvider.GetRequiredService<TenantContext>().Resolve(accountBefore);
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var userId = await db.Users.Where(user => user.Email == emailBefore).Select(user => user.Id).SingleAsync();
            var stepUp = scope.ServiceProvider.GetRequiredService<IStepUpGrantService>();
            factory.BeforeCommand.Arm("FOR NO KEY UPDATE", () => RotatePasswordAsync(accountBefore, emailBefore, rotatedBefore));
            var refused = await stepUp.IssueAsync(accountBefore, userId, TestHarness.Password, code: null, passkey: null);
            Assert.True(factory.BeforeCommand.Fired, "the password reset never landed before UserRowLock");
            Assert.True(refused.IsFailure);
            Assert.Equal("Users.CurrentPasswordIncorrect", refused.Error.Code);
        }

        // Ordering 2: step-up holds UserRowLock at the failed-count reset; a
        // concurrent password reset queues behind the row lock until step-up
        // commits with the OLD SecurityStamp, then rotates it so the grant is
        // immediately rejected by ValidateAsync.
        var emailDuring = $"step-up-proof-during-{Guid.NewGuid():N}@test.local";
        var rotatedDuring = TemporaryPassword.Generate();
        var accountDuring = await factory.SeedAccountWithUserAsync(emailDuring);
        await PrimeFailedCountAsync(emailDuring);

        using var scopeDuring = factory.Services.CreateScope();
        scopeDuring.ServiceProvider.GetRequiredService<TenantContext>().Resolve(accountDuring);
        var dbDuring = scopeDuring.ServiceProvider.GetRequiredService<AppDbContext>();
        var userIdDuring = await dbDuring.Users.Where(user => user.Email == emailDuring)
            .Select(user => user.Id).SingleAsync();
        var stepUpDuring = scopeDuring.ServiceProvider.GetRequiredService<IStepUpGrantService>();

        factory.CredentialResetBarrier.Arm();
        var issueTask = stepUpDuring.IssueAsync(accountDuring, userIdDuring, TestHarness.Password, code: null, passkey: null);
        Task? rotateTask = null;
        try
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            await factory.CredentialResetBarrier.WaitUntilReachedAsync(timeout.Token);

            rotateTask = RotatePasswordAsync(accountDuring, emailDuring, rotatedDuring);
            Assert.NotSame(rotateTask, await Task.WhenAny(rotateTask, Task.Delay(150)));
        }
        finally
        {
            factory.CredentialResetBarrier.Release();
        }

        var issued = await issueTask;
        await rotateTask!;
        Assert.True(issued.IsSuccess);
        var validated = await stepUpDuring.ValidateAsync(accountDuring, userIdDuring, issued.Value.Token);
        Assert.True(validated.IsFailure);
        Assert.Equal(Cluckwork.Application.Modules.Access.Contracts.StepUpErrorCodes.Required, validated.Error.Code);
    }

    // #1279, #1626: an enrolled user's password check takes Lock #1 without
    // resetting the counter, and the code check takes Lock #2. The reset lands
    // between Lock #1 and Lock #2: the code is right, the password proof is gone.
    [Fact]
    public async Task EnrolledStepUpThatVerifiedTheOldPassword_CannotAdoptAConcurrentPasswordReset()
    {
        var email = $"step-up-proof-race-{Guid.NewGuid():N}@test.local";
        var rotatedPassword = TemporaryPassword.Generate();
        var accountId = await factory.SeedAccountWithUserAsync(email);
        var factor = await factory.EnrolTwoFactorAsync(email);

        using var scope = factory.Services.CreateScope();
        scope.ServiceProvider.GetRequiredService<TenantContext>().Resolve(accountId);
        var stepUp = scope.ServiceProvider.GetRequiredService<IStepUpGrantService>();
        var locks = 0;
        factory.BeforeCommand.Arm("FOR NO KEY UPDATE", () =>
            Interlocked.Increment(ref locks) == 2
                ? RotatePasswordAsync(accountId, email, rotatedPassword)
                : Task.CompletedTask, times: 2);

        var issued = await stepUp.IssueAsync(accountId, factor.UserId, TestHarness.Password, await factory.NextTotpCodeAsync(email), passkey: null);

        Assert.Equal(2, Volatile.Read(ref locks));
        Assert.True(factory.BeforeCommand.Fired, "the password reset never landed before Lock #2");
        factory.BeforeCommand.Disarm();
        Assert.True(issued.IsFailure);
        Assert.Equal("Users.CurrentPasswordIncorrect", issued.Error.Code);
    }

    [Theory]
    [InlineData("wrong-password")]
    [InlineData(TestHarness.Password)]
    public async Task DisabledLogin_PerformsOneFullHashWithoutMutatingLockout(string password)
    {
        var email = $"disabled-login-cost-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(email);
        await DisableAsync(accountId, email);
        factory.Hasher.Reset();

        var response = await factory.TryLoginAsync(email, password);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal(1, factory.Hasher.VerifyCount);
        await AssertLockoutUntouchedAsync(accountId, email);
    }

    [Theory]
    [InlineData("wrong-password")]
    [InlineData(TestHarness.Password)]
    public async Task DisabledStepUp_PerformsOneFullHashWithoutMutatingLockout(string password)
    {
        var email = $"disabled-step-up-cost-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(email);
        await DisableAsync(accountId, email);
        using var scope = factory.Services.CreateScope();
        scope.ServiceProvider.GetRequiredService<TenantContext>().Resolve(accountId);
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var userId = await db.Users.Where(user => user.Email == email)
            .Select(user => user.Id).SingleAsync();
        var stepUp = scope.ServiceProvider.GetRequiredService<IStepUpGrantService>();
        factory.Hasher.Reset();

        var result = await stepUp.IssueAsync(accountId, userId, password, code: null, passkey: null);

        Assert.True(result.IsFailure);
        Assert.Equal("Users.CurrentPasswordIncorrect", result.Error.Code);
        Assert.Equal(1, factory.Hasher.VerifyCount);
        await AssertLockoutUntouchedAsync(accountId, email);
    }

    private async Task PrimeFailedCountAsync(string email)
    {
        Assert.Equal(HttpStatusCode.Unauthorized,
            (await factory.TryLoginAsync(email, "wrong-password")).StatusCode);
    }

    private Task RotatePasswordAsync(Guid accountId, string email, string rotatedPassword) =>
        factory.WithTenantScopeAsync(accountId, async db =>
        {
            var hash = new PasswordHasher<ApplicationUser>().HashPassword(new ApplicationUser(), rotatedPassword);
            var securityStamp = Guid.NewGuid().ToString();
            var concurrencyStamp = Guid.NewGuid().ToString();
            var updated = await db.Users
                .Where(candidate => candidate.Email == email)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(u => u.PasswordHash, hash)
                    .SetProperty(u => u.CredentialEpoch, u => u.CredentialEpoch + 1)
                    .SetProperty(u => u.SecurityStamp, securityStamp)
                    .SetProperty(u => u.ConcurrencyStamp, concurrencyStamp));
            Assert.Equal(1, updated);
        });

    private Task DisableAsync(Guid accountId, string email) =>
        factory.WithTenantScopeAsync(accountId, async db =>
        {
            var user = await db.Users.SingleAsync(candidate => candidate.Email == email);
            user.DisabledAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync();
        });

    private async Task AssertLockoutUntouchedAsync(Guid accountId, string email)
    {
        var state = await factory.WithTenantScopeAsync(accountId, async db => await db.Users
            .Where(user => user.Email == email)
            .Select(user => new { user.AccessFailedCount, user.LockoutEnd })
            .SingleAsync());
        Assert.Equal(0, state.AccessFailedCount);
        Assert.Null(state.LockoutEnd);
    }
}
