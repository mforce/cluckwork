using System.Diagnostics;
using System.Net;
using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Infrastructure.Modules.Access.Identity;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Xunit.Abstractions;

namespace Cluckwork.Api.IntegrationTests;

public class SmallPoolLoginFactory : CluckworkWebApplicationFactory
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.UseSetting("ConnectionStrings:Default", ConnectionString + ";Maximum Pool Size=10;Timeout=2");
    }
}

public sealed class SmallPoolBarrierLoginFactory : SmallPoolLoginFactory
{
    public MultiAccountBarrierHasher Hasher { get; } = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureTestServices(services =>
            services.AddSingleton<IPasswordHasher<ApplicationUser>>(Hasher));
    }
}

public sealed class MultiAccountBarrierHasher : IPasswordHasher<ApplicationUser>
{
    private readonly PasswordHasher<ApplicationUser> _inner = new();
    private HashSet<string> _heldEmails = [];
    private int _targetCount;
    private int _entered;
    private TaskCompletionSource _reached = NewSignal();
    private ManualResetEventSlim _release = new(initialState: true);

    public void ArmHold(IEnumerable<string> emails, int waitForCount)
    {
        _heldEmails = new HashSet<string>(emails, StringComparer.OrdinalIgnoreCase);
        _targetCount = waitForCount;
        Interlocked.Exchange(ref _entered, 0);
        _reached = NewSignal();
        _release = new ManualResetEventSlim(initialState: false);
    }

    public Task WaitUntilReachedAsync(CancellationToken ct) => _reached.Task.WaitAsync(ct);

    public void Release() => _release.Set();

    public void Reset()
    {
        _heldEmails = [];
        _targetCount = 0;
        _release.Set();
    }

    public string HashPassword(ApplicationUser user, string password) =>
        _inner.HashPassword(user, password);

    public PasswordVerificationResult VerifyHashedPassword(
        ApplicationUser user, string hashedPassword, string providedPassword)
    {
        if (user.Email is not null && _heldEmails.Contains(user.Email))
        {
            if (Interlocked.Increment(ref _entered) >= _targetCount)
                _reached.TrySetResult();
            _release.Wait(TimeSpan.FromSeconds(15));
        }

        return _inner.VerifyHashedPassword(user, hashedPassword, providedPassword);
    }

    private static TaskCompletionSource NewSignal() =>
        new(TaskCreationOptions.RunContinuationsAsynchronously);
}

// #1626: real PasswordHasher, no test hooks.
// Proves the parallel serialization-staircase enumeration oracle stays closed:
// existing-email and missing-email parallel bursts serialize identically behind
// PasswordVerificationGate (a ~4 ms single-request write-path gap from the
// existing-user lockout-charge transaction remains a known limit).
public sealed class PasswordVerificationTimingTests(CluckworkWebApplicationFactory factory, ITestOutputHelper output)
    : IClassFixture<CluckworkWebApplicationFactory>
{
    private const int Burst = 4;

    private async Task<long> BurstMsAsync(string farmCode, string email)
    {
        var clients = Enumerable.Range(0, Burst).Select(_ => factory.CreateClient()).ToArray();
        var sw = Stopwatch.StartNew();
        var responses = await Task.WhenAll(clients.Select(c =>
            c.PostAsJsonAsync("/api/v1/auth/login", new { farmCode, email, password = $"Wrong!{Guid.NewGuid():N}" })));
        sw.Stop();
        Assert.All(responses, r => Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode));
        return sw.ElapsedMilliseconds;
    }

    [Fact]
    public async Task ExistingAndMissingEmailBursts_SerializeIdentically()
    {
        var warm = $"warm-{Guid.NewGuid():N}@test.local";
        await factory.SeedAccountWithUserAsync(warm);
        var warmFarm = await factory.FarmCodeForAsync(warm);
        await BurstMsAsync(warmFarm, warm);
        await BurstMsAsync(warmFarm, $"nobody-{Guid.NewGuid():N}@test.local");

        var existing = new List<long>();
        var missing = new List<long>();
        for (var round = 0; round < 9; round++)
        {
            var email = $"enum-{Guid.NewGuid():N}@test.local";
            await factory.SeedAccountWithUserAsync(email);
            var farmCode = await factory.FarmCodeForAsync(email);
            var nobody = $"nobody-{Guid.NewGuid():N}@test.local";
            if (round % 2 == 0)
            {
                existing.Add(await BurstMsAsync(farmCode, email));
                missing.Add(await BurstMsAsync(farmCode, nobody));
            }
            else
            {
                missing.Add(await BurstMsAsync(farmCode, nobody));
                existing.Add(await BurstMsAsync(farmCode, email));
            }
        }

        var existingMedian = existing.Order().ElementAt(4);
        var missingMedian = missing.Order().ElementAt(4);
        output.WriteLine($"cores={Environment.ProcessorCount} burst={Burst}");
        output.WriteLine($"existing ms: {string.Join(", ", existing)}  median={existingMedian}");
        output.WriteLine($"missing  ms: {string.Join(", ", missing)}  median={missingMedian}");

        Assert.True(existingMedian < 1.5 * missingMedian,
            $"existing-email burst median {existingMedian} ms >= 1.5x missing-email burst median {missingMedian} ms");
        Assert.True(missingMedian < 1.5 * existingMedian,
            $"missing-email burst median {missingMedian} ms >= 1.5x existing-email burst median {existingMedian} ms");
    }
}

public sealed class PasswordVerificationPoolResilienceTests(SmallPoolLoginFactory factory, ITestOutputHelper output)
    : IClassFixture<SmallPoolLoginFactory>
{
    [Fact]
    public async Task BurstAtOneAccount_DoesNotStarveAnotherFarmsLogin()
    {
        var victim = $"victim-{Guid.NewGuid():N}@test.local";
        await factory.SeedAccountWithUserAsync(victim);
        var victimFarm = await factory.FarmCodeForAsync(victim);

        var bystander = $"bystander-{Guid.NewGuid():N}@test.local";
        await factory.SeedAccountWithUserAsync(bystander);
        var bystanderFarm = await factory.FarmCodeForAsync(bystander);
        Assert.Equal(HttpStatusCode.OK, (await factory.TryLoginAsync(bystander, TestHarness.Password)).StatusCode);

        var burst = Enumerable.Range(0, 80).Select(_ => factory.CreateClient()
            .PostAsJsonAsync("/api/v1/auth/login",
                new { farmCode = victimFarm, email = victim, password = $"Wrong!{Guid.NewGuid():N}" })).ToArray();

        await Task.Delay(300);
        var sw = Stopwatch.StartNew();
        var bystanderLogin = await factory.CreateClient().PostAsJsonAsync("/api/v1/auth/login",
            new { farmCode = bystanderFarm, email = bystander, password = TestHarness.Password });
        sw.Stop();
        var burstResponses = await Task.WhenAll(burst);

        output.WriteLine($"bystander login: {(int)bystanderLogin.StatusCode} in {sw.ElapsedMilliseconds} ms");
        output.WriteLine("victim burst statuses: " + string.Join(", ",
            burstResponses.GroupBy(r => (int)r.StatusCode).Select(g => $"{g.Key}x{g.Count()}")));
        Assert.Equal(HttpStatusCode.OK, bystanderLogin.StatusCode);
        Assert.True(sw.ElapsedMilliseconds < 2_000,
            $"bystander login took {sw.ElapsedMilliseconds} ms (expected < 2000 ms without pool exhaustion)");
        Assert.All(burstResponses, r => Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode));
    }
}

// #1626: holds more distinct accounts inside PBKDF2 simultaneously than the
// 10-connection pool holds. Opening and holding a pooled DB connection inside
// the gate across PBKDF2 exhausts the pool and causes the bystander login to
// fail instead of succeeding immediately.
public sealed class PasswordVerificationMultiAccountPoolTests(SmallPoolBarrierLoginFactory factory, ITestOutputHelper output)
    : IClassFixture<SmallPoolBarrierLoginFactory>, IDisposable
{
    public void Dispose() => factory.Hasher.Reset();

    [Fact]
    public async Task ConcurrentVerificationsAcrossMoreAccountsThanPoolSize_DoNotExhaustPool()
    {
        const int accountCount = 12;
        const int poolSize = 10;

        var victims = new List<(string Email, string FarmCode)>(accountCount);
        for (var i = 0; i < accountCount; i++)
        {
            var email = $"pool-victim-{i}-{Guid.NewGuid():N}@test.local";
            await factory.SeedAccountWithUserAsync(email);
            victims.Add((email, await factory.FarmCodeForAsync(email)));
        }

        var bystander = $"pool-bystander-{Guid.NewGuid():N}@test.local";
        await factory.SeedAccountWithUserAsync(bystander);
        var bystanderFarm = await factory.FarmCodeForAsync(bystander);
        Assert.Equal(HttpStatusCode.OK, (await factory.TryLoginAsync(bystander, TestHarness.Password)).StatusCode);

        factory.Hasher.ArmHold(victims.Select(v => v.Email), waitForCount: poolSize);
        var victimTasks = victims.Select(v => factory.CreateClient().PostAsJsonAsync(
            "/api/v1/auth/login", new { farmCode = v.FarmCode, email = v.Email, password = $"Wrong!{Guid.NewGuid():N}" })).ToArray();

        HttpResponseMessage bystanderLogin;
        Stopwatch sw;
        try
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            await factory.Hasher.WaitUntilReachedAsync(timeout.Token);

            sw = Stopwatch.StartNew();
            bystanderLogin = await factory.CreateClient().PostAsJsonAsync("/api/v1/auth/login",
                new { farmCode = bystanderFarm, email = bystander, password = TestHarness.Password });
            sw.Stop();
        }
        finally
        {
            factory.Hasher.Release();
        }

        var victimResponses = await Task.WhenAll(victimTasks);
        output.WriteLine($"bystander login while {poolSize}+ accounts held in PBKDF2: {(int)bystanderLogin.StatusCode} in {sw.ElapsedMilliseconds} ms");
        Assert.Equal(HttpStatusCode.OK, bystanderLogin.StatusCode);
        Assert.True(sw.ElapsedMilliseconds < 2_000,
            $"bystander login took {sw.ElapsedMilliseconds} ms (expected < 2000 ms without pool exhaustion)");
        Assert.All(victimResponses, r => Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode));
    }
}
