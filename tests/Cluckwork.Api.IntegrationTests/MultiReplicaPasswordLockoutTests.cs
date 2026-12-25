using System.Net;
using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Api.IntegrationTests.SharedState;
using Cluckwork.Application.Common;
using Cluckwork.Infrastructure.Modules.Access.Identity;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Serilog.Core;
using Serilog.Events;

namespace Cluckwork.Api.IntegrationTests;

// #1626: multi-replica integration proof over real Postgres + real Redis.
// Two separate WebApplicationFactory instances (with distinct
// PasswordVerificationGate singletons) share one Postgres database, one Redis
// container, and one SharedState:Redis:KeyNamespace.
public sealed class MultiReplicaPasswordLockoutTests(RedisFixture redis)
    : IClassFixture<RedisFixture>, IAsyncLifetime
{
    private const int BurstSize = 8;
    private const int LockoutThreshold = 5;

    private MultiReplicaFactory _replicaA = null!;
    private WebApplicationFactory<Program> _replicaB = null!;

    public async Task InitializeAsync()
    {
        var keyNamespace = $"cluckwork-multi-replica-{Guid.NewGuid():N}";
        _replicaA = new MultiReplicaFactory(redis.ConnectionString, keyNamespace);
        await _replicaA.InitializeAsync();
        _replicaB = _replicaA.WithWebHostBuilder(builder =>
            builder.UseSetting("Database:MigrateOnStartup", "false"));
        _ = _replicaB.Services;

        Assert.NotSame(
            _replicaA.Services.GetRequiredService<PasswordVerificationGate>(),
            _replicaB.Services.GetRequiredService<PasswordVerificationGate>());

        // Warm up both replicas' HTTP, EF, and Npgsql pipelines so cross-replica
        // concurrency tests race at PasswordVerificationGate rather than cold start.
        var warmupPayload = new { farmCode = "nonexistent-warmup", email = "warmup@test.local", password = WrongPassword() };
        await Task.WhenAll(
            _replicaA.CreateClient().PostAsJsonAsync("/api/v1/auth/login", warmupPayload),
            _replicaB.CreateClient().PostAsJsonAsync("/api/v1/auth/login", warmupPayload));
    }

    public async Task DisposeAsync()
    {
        _replicaB?.Dispose();
        if (_replicaA is not null)
            await _replicaA.DisposeAsync();
    }

    private static string WrongPassword() => $"Wrong!{Guid.NewGuid():N}";

    private async Task<(Guid AccountId, Guid UserId, string Email, string FarmCode)> SeedUserAsync()
    {
        var email = $"multilock-{Guid.NewGuid():N}@test.local";
        var accountId = await _replicaA.SeedAccountWithUserAsync(email);
        var farmCode = await _replicaA.FarmCodeForAsync(email);
        var userId = await _replicaA.WithTenantScopeAsync(accountId,
            db => db.Users.Where(u => u.Email == email).Select(u => u.Id).SingleAsync());
        return (accountId, userId, email, farmCode);
    }

    private Task<(int AccessFailed, DateTimeOffset? LockoutEnd)> LockoutStateAsync(Guid accountId, Guid userId) =>
        _replicaA.WithTenantScopeAsync(accountId, async db =>
        {
            var row = await db.Users.AsNoTracking()
                .Where(u => u.Id == userId)
                .Select(u => new { u.AccessFailedCount, u.LockoutEnd })
                .SingleAsync();
            return (row.AccessFailedCount, row.LockoutEnd);
        });

    private Task SetFailedCountAsync(Guid accountId, Guid userId, int count) =>
        _replicaA.WithTenantScopeAsync(accountId, db =>
            db.Users.Where(u => u.Id == userId)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(u => u.AccessFailedCount, count)
                    .SetProperty(u => u.LockoutEnd, (DateTimeOffset?)null)));

    private int CountEvents(string name) => _replicaA.Sink.Events.Count(e =>
        e.Properties.TryGetValue("SecurityEvent", out var value)
        && value is ScalarValue { Value: string s } && s == name);

    private List<LogEvent> LockedOutEventsFor(Guid userId) =>
        [.. _replicaA.Sink.Events.Where(e =>
            e.Properties.TryGetValue("SecurityEvent", out var ev)
            && ev is ScalarValue { Value: string s } && s == SecurityEvents.AccountLockedOut
            && e.Properties.TryGetValue("UserId", out var id)
            && id.ToString().Contains(userId.ToString(), StringComparison.OrdinalIgnoreCase))];

    [Fact]
    public async Task EightConcurrentWrongPasswords_SplitAcrossTwoReplicas_Serialize_VerifyFive_AndLockOnce()
    {
        var (accountId, userId, email, farmCode) = await SeedUserAsync();
        _replicaA.Sink.Events.Clear();
        _replicaA.UserUpdates.Reset();
        _replicaA.Hasher.BeginTracking(userId, overlapDelayMs: 60);

        try
        {
            var replicaATasks = Enumerable.Range(0, BurstSize / 2).Select(_ =>
                _replicaA.CreateClient().PostAsJsonAsync("/api/v1/auth/login",
                    new { farmCode, email, password = WrongPassword() }));
            var replicaBTasks = Enumerable.Range(0, BurstSize / 2).Select(_ =>
                _replicaB.CreateClient().PostAsJsonAsync("/api/v1/auth/login",
                    new { farmCode, email, password = WrongPassword() }));

            var responses = await Task.WhenAll(replicaATasks.Concat(replicaBTasks));

            Assert.All(responses, r => Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode));
            Assert.Equal(LockoutThreshold, _replicaA.Hasher.UnlockedVerifications);
            Assert.Equal(BurstSize - LockoutThreshold, _replicaA.Hasher.LockedTimingVerifications);
            Assert.Equal(1, _replicaA.Hasher.MaxConcurrent);
            Assert.Equal(LockoutThreshold, _replicaA.UserUpdates.Count);
            var (failed, lockoutEnd) = await LockoutStateAsync(accountId, userId);
            Assert.Equal(0, failed);
            Assert.NotNull(lockoutEnd);
            Assert.Single(LockedOutEventsFor(userId));
            Assert.Equal(BurstSize, CountEvents(SecurityEvents.LoginFailed));
        }
        finally
        {
            _replicaA.Hasher.Reset();
        }
    }

    [Fact]
    public async Task RacingCorrectPasswordOnReplicaB_WhileReplicaALocksOut_IsRefusedWithoutMinting()
    {
        var (accountId, userId, email, farmCode) = await SeedUserAsync();
        await SetFailedCountAsync(accountId, userId, LockoutThreshold - 1);
        _replicaA.Sink.Events.Clear();
        _replicaA.Hasher.ArmHoldOnNext(userId);

        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(15));
        var fifthWrongOnA = _replicaA.CreateClient().PostAsJsonAsync(
            "/api/v1/auth/login", new { farmCode, email, password = WrongPassword() });
        await _replicaA.Hasher.WaitUntilHoldEnteredAsync(timeout.Token);

        var racingCorrectOnB = _replicaB.CreateClient().PostAsJsonAsync(
            "/api/v1/auth/login", new { farmCode, email, password = TestHarness.Password });
        try
        {
            Assert.NotSame(racingCorrectOnB, await Task.WhenAny(racingCorrectOnB, Task.Delay(400)));
            Assert.Equal(1, _replicaA.Hasher.UnlockedVerifications);
            Assert.Equal(1, _replicaA.Hasher.MaxConcurrent);
        }
        finally
        {
            _replicaA.Hasher.ReleaseHold();
        }

        try
        {
            var fifthResponse = await fifthWrongOnA;
            var racingResponse = await racingCorrectOnB;
            Assert.Equal(HttpStatusCode.Unauthorized, fifthResponse.StatusCode);
            Assert.Equal(HttpStatusCode.Unauthorized, racingResponse.StatusCode);
            Assert.False(racingResponse.Headers.Contains("Set-Cookie"));
            Assert.Equal(0, await _replicaA.WithTenantScopeAsync(accountId,
                db => db.RefreshTokens.CountAsync(t => t.UserId == userId)));
            var (failed, lockoutEnd) = await LockoutStateAsync(accountId, userId);
            Assert.Equal(0, failed);
            Assert.NotNull(lockoutEnd);
            Assert.Single(LockedOutEventsFor(userId));
        }
        finally
        {
            _replicaA.Hasher.Reset();
        }
    }

    [Fact]
    public async Task MissingEmailHoldOnReplicaAInFarmA_NeverBlocksFarmBLoginOnReplicaB_EvenWithIdenticalEmail()
    {
        var farmAEmail = $"mr-owner-a-{Guid.NewGuid():N}@test.local";
        var farmBEmail = $"mr-shared-{Guid.NewGuid():N}@test.local";
        await _replicaA.SeedAccountWithUserAsync(farmAEmail);
        await _replicaA.SeedAccountWithUserAsync(farmBEmail);
        var farmACode = await _replicaA.FarmCodeForAsync(farmAEmail);
        var farmBCode = await _replicaA.FarmCodeForAsync(farmBEmail);

        _replicaA.Hasher.ArmHoldOnNext(Guid.Empty);
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(15));
        var farmAMissingOnA = _replicaA.CreateClient().PostAsJsonAsync(
            "/api/v1/auth/login", new { farmCode = farmACode, email = farmBEmail, password = WrongPassword() });
        await _replicaA.Hasher.WaitUntilHoldEnteredAsync(timeout.Token);

        HttpResponseMessage farmBLoginOnB;
        try
        {
            var farmBTask = _replicaB.CreateClient().PostAsJsonAsync(
                "/api/v1/auth/login", new { farmCode = farmBCode, email = farmBEmail, password = TestHarness.Password });
            var completed = await Task.WhenAny(farmBTask, Task.Delay(TimeSpan.FromSeconds(3)));
            Assert.Same(farmBTask, completed);
            farmBLoginOnB = await farmBTask;
        }
        finally
        {
            _replicaA.Hasher.ReleaseHold();
            _replicaA.Hasher.Reset();
        }

        Assert.Equal(HttpStatusCode.Unauthorized, (await farmAMissingOnA).StatusCode);
        Assert.Equal(HttpStatusCode.OK, farmBLoginOnB.StatusCode);
    }

    private sealed class MultiReplicaFactory(string redisConnectionString, string keyNamespace)
        : CluckworkWebApplicationFactory
    {
        public TrackedPasswordHasher Hasher { get; } = new();
        public UserUpdateCounterInterceptor UserUpdates { get; } = new();
        public SecurityEventLoggingFactory.CollectingSink Sink { get; } = new();

        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            base.ConfigureWebHost(builder);
            builder.UseSetting("SharedState:Redis:ConnectionString", redisConnectionString);
            builder.UseSetting("SharedState:Redis:KeyNamespace", keyNamespace);
            builder.ConfigureTestServices(services =>
            {
                services.AddSingleton<IPasswordHasher<ApplicationUser>>(Hasher);
                services.AddSingleton<ILogEventSink>(Sink);
                services.AddDbContext<AppDbContext>((_, options) =>
                    options.AddInterceptors(UserUpdates));
            });
        }
    }
}
