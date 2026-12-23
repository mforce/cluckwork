using System.Diagnostics;
using System.Net;
using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Infrastructure.Modules.Access.Identity;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;
using Xunit.Abstractions;

namespace Cluckwork.Api.IntegrationTests;

public sealed class SmallPoolLoginFactory : CluckworkWebApplicationFactory
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.UseSetting("ConnectionStrings:Default", ConnectionString + ";Maximum Pool Size=10;Timeout=2");
    }
}

// #1626 (Option 1A): real PasswordHasher, no test hooks.
// Proves both regressions surfaced during v1 review remain closed:
//   - F1: existing-email and missing-email parallel bursts serialize
//     identically behind PasswordVerificationGate (no timing oracle).
//   - F2: an 80-request wrong-password burst against one account holds zero
//     pooled connections across PBKDF2 and never starves another farm's login.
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
    public async Task ExistingEmailBurst_IsNotDistinguishableFromMissingEmailBurst()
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
        var victimAccount = await factory.SeedAccountWithUserAsync(victim);
        var victimFarm = await factory.FarmCodeForAsync(victim);
        var normalizer = factory.Services.GetRequiredService<ILookupNormalizer>();
        var victimStripe = PasswordVerificationGate.StripeIndexForEmail(
            victimAccount, normalizer.NormalizeEmail(victim)!);

        // Pick a bystander whose stripe is distinct from the victim's so a 1/512
        // hash collision cannot make the test wait on the victim's own stripe.
        string bystander;
        Guid bystanderAccount;
        do
        {
            bystander = $"bystander-{Guid.NewGuid():N}@test.local";
            bystanderAccount = await factory.SeedAccountWithUserAsync(bystander);
        }
        while (PasswordVerificationGate.StripeIndexForEmail(
            bystanderAccount, normalizer.NormalizeEmail(bystander)!) == victimStripe);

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
