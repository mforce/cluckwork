using System.Security.Cryptography;
using System.Text;
using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Infrastructure.Modules.Access.Identity;
using Cluckwork.Infrastructure.RateLimiting;
using Cluckwork.Infrastructure.SharedState;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;

namespace Cluckwork.Api.IntegrationTests.SharedState;

// #545, #1626 — Program must use the same bound SharedStateOptions namespace
// for the auth counter, report cap, and password verification gate. Each
// backing store has its own key shape, so checking all three proves full wiring
// and non-collision under the shared namespace.
public sealed class SharedStateNamespaceWiringTests(RedisFixture redis) : IClassFixture<RedisFixture>
{
    private const string KeyNamespace = "shared-state-namespace-wiring";

    [Fact]
    public async Task AuthCounterReportCapAndPasswordGate_UseTheConfiguredSharedStateNamespace()
    {
        var factory = new NamespaceFactory(redis.ConnectionString);
        try
        {
            await factory.InitializeAsync();

            var counter = factory.Services.GetRequiredService<IFixedWindowCounter>();
            await counter.IncrementAsync("auth-login:namespace-wiring", TimeSpan.FromHours(24));

            var accountId = Guid.NewGuid();
            var cap = factory.Services.GetRequiredService<DistributedReportConcurrencyLimiter>();
            await using var permit = await cap.AcquireAsync(accountId);
            Assert.NotNull(permit);

            const string normalizedEmail = "SECRET-PII-USER@EXAMPLE.COM";
            var expectedEmailHash = Convert.ToHexStringLower(
                SHA256.HashData(Encoding.UTF8.GetBytes($"e:{normalizedEmail}")));
            var expectedGateKey = $"{KeyNamespace}:lease:pwd-verify:{accountId:N}:{expectedEmailHash}";

            var gate = factory.Services.GetRequiredService<PasswordVerificationGate>();
            List<string>? keysWhileHeld = null;
            await gate.RunForEmailAsync(accountId, normalizedEmail, async _ =>
            {
                keysWhileHeld = await ListNamespaceKeysAsync();
                return true;
            }, CancellationToken.None);

            Assert.NotNull(keysWhileHeld);
            Assert.Contains(keysWhileHeld, key => key.StartsWith(
                $"{{{KeyNamespace}:win:auth-login:namespace-wiring}}:", StringComparison.Ordinal));
            Assert.Contains($"{KeyNamespace}:lease:report-cc:{accountId:N}:0", keysWhileHeld);
            Assert.Contains(expectedGateKey, keysWhileHeld);
            Assert.DoesNotContain(keysWhileHeld, key =>
                key.Contains("SECRET-PII-USER", StringComparison.OrdinalIgnoreCase)
                || key.Contains("EXAMPLE.COM", StringComparison.OrdinalIgnoreCase));

            var keysAfterRelease = await ListNamespaceKeysAsync();
            Assert.DoesNotContain(expectedGateKey, keysAfterRelease);
        }
        finally
        {
            await factory.DisposeAsync();
        }
    }

    private async Task<List<string>> ListNamespaceKeysAsync()
    {
        var keys = new List<string>();
        foreach (var endpoint in redis.Redis.GetEndPoints())
        {
            var server = redis.Redis.GetServer(endpoint);
            await foreach (var key in server.KeysAsync(pattern: $"*{KeyNamespace}*"))
                keys.Add(key.ToString());
        }

        return keys;
    }

    private sealed class NamespaceFactory(string redisConnection) : CluckworkWebApplicationFactory
    {
        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            base.ConfigureWebHost(builder);
            builder.UseSetting("SharedState:Redis:ConnectionString", redisConnection);
            builder.UseSetting("SharedState:Redis:KeyNamespace", KeyNamespace);
        }
    }
}
