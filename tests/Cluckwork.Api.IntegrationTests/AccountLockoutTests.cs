using Cluckwork.Infrastructure.Modules.Access.Identity;
using System.Net;
using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;

namespace Cluckwork.Api.IntegrationTests;

// #128 — the configured account lockout must actually fire: repeated failed
// logins lock the account (rejecting even the correct password), a success
// resets the counter, and lockout is per-account. The shared factory disables
// the #143 per-IP rate limiter, so these multi-attempt loops exercise lockout
// in isolation.
[Collection(IntegrationCollection.Name)]
public sealed class AccountLockoutTests(CluckworkWebApplicationFactory factory)
{
    private const int MaxAttempts = 5; // opts.Lockout.MaxFailedAccessAttempts
    private const string WrongPassword = "WrongPassw0rd!x";

    // #532 — instance, not static, so it can resolve the farm code of the account
    // this test seeded. SeedAccountWithUserAsync mints a fresh account per test,
    // so a hardcoded default-farm answers Auth.UnknownFarmCode for every one.
    private async Task<HttpResponseMessage> PostLoginAsync(HttpClient client, string email, string password)
    {
        var farmCode = await factory.FarmCodeForAsync(email);
        return await client.PostAsJsonAsync("/api/v1/auth/login", new { farmCode, email, password });
    }

    private async Task<string> SeedUserAsync()
    {
        var email = $"lock-{Guid.NewGuid():N}@test.local";
        await factory.SeedAccountWithUserAsync(email);
        return email;
    }

    [Fact]
    public async Task Account_locks_after_max_failed_attempts_and_then_rejects_the_correct_password()
    {
        var email = await SeedUserAsync();
        var client = factory.CreateClient();

        for (var i = 0; i < MaxAttempts; i++)
            Assert.Equal(HttpStatusCode.Unauthorized,
                (await PostLoginAsync(client, email, WrongPassword)).StatusCode);

        // Locked now: the CORRECT password is refused with the same generic 401.
        Assert.Equal(HttpStatusCode.Unauthorized,
            (await PostLoginAsync(client, email, TestHarness.Password)).StatusCode);
    }

    [Fact]
    public async Task Successful_login_resets_the_failure_count()
    {
        var email = await SeedUserAsync();
        var client = factory.CreateClient();

        // One below the threshold — not locked yet.
        for (var i = 0; i < MaxAttempts - 1; i++)
            Assert.Equal(HttpStatusCode.Unauthorized,
                (await PostLoginAsync(client, email, WrongPassword)).StatusCode);

        // Correct password succeeds and resets the counter to zero.
        Assert.Equal(HttpStatusCode.OK,
            (await PostLoginAsync(client, email, TestHarness.Password)).StatusCode);

        // Without the reset, 4 + 4 failures would cross the threshold and lock the
        // account; with it the count is only 4, so the correct password still works.
        for (var i = 0; i < MaxAttempts - 1; i++)
            Assert.Equal(HttpStatusCode.Unauthorized,
                (await PostLoginAsync(client, email, WrongPassword)).StatusCode);

        Assert.Equal(HttpStatusCode.OK,
            (await PostLoginAsync(client, email, TestHarness.Password)).StatusCode);
    }

    [Fact]
    public async Task Parallel_failed_attempts_are_all_counted_and_still_lock()
    {
        var email = await SeedUserAsync();

        // Fire the threshold's worth of wrong-password logins concurrently. Each
        // uses its own client (own request scope + DbContext). AccessFailedAsync
        // persists under an optimistic-concurrency stamp, so without the retry the
        // racing increments would be dropped and the account would NOT lock; the
        // retry makes every failure count.
        await Task.WhenAll(Enumerable.Range(0, MaxAttempts).Select(_ =>
            PostLoginAsync(factory.CreateClient(), email, WrongPassword)));

        Assert.Equal(HttpStatusCode.Unauthorized,
            (await PostLoginAsync(factory.CreateClient(), email, TestHarness.Password)).StatusCode);
    }

    // #273, #1626 — AccountLockout.RecordFailedAccessAsync now requires
    // UserRowLock and returns true ONLY on the transition from unlocked to
    // locked: once the fifth failure locks the row, a subsequent call under
    // UserRowLock observes the already-locked row and returns false without
    // double-reporting Auth.AccountLockedOut.
    [Fact]
    public async Task Already_locked_row_under_user_lock_does_not_report_a_second_transition()
    {
        var email = $"lock-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(email);
        Guid userId;

        using (var seedScope = factory.Services.CreateScope())
        {
            var seedUsers = seedScope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
            var seedDb = seedScope.ServiceProvider.GetRequiredService<AppDbContext>();
            var seedUser = await seedUsers.FindByEmailAsync(email);
            userId = seedUser!.Id;
            for (var i = 0; i < MaxAttempts - 1; i++)
            {
                await AmbientTransaction.RunOwnedAsync(seedDb.Database, async (tx, ct) =>
                {
                    var held = await UserRowLock.LoadLockedAsync(seedDb, accountId, userId, ct);
                    Assert.NotNull(held);
                    Assert.False(await AccountLockout.RecordFailedAccessAsync(seedUsers, seedDb, held));
                    await tx.CommitAsync(ct);
                    return true;
                });
            }
        }

        using var scopeA = factory.Services.CreateScope();
        var usersA = scopeA.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var dbA = scopeA.ServiceProvider.GetRequiredService<AppDbContext>();
        var aTransitioned = await AmbientTransaction.RunOwnedAsync(dbA.Database, async (tx, ct) =>
        {
            var held = await UserRowLock.LoadLockedAsync(dbA, accountId, userId, ct);
            Assert.NotNull(held);
            var transitioned = await AccountLockout.RecordFailedAccessAsync(usersA, dbA, held);
            await tx.CommitAsync(ct);
            return transitioned;
        });

        using var scopeB = factory.Services.CreateScope();
        var usersB = scopeB.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var dbB = scopeB.ServiceProvider.GetRequiredService<AppDbContext>();
        var bTransitioned = await AmbientTransaction.RunOwnedAsync(dbB.Database, async (tx, ct) =>
        {
            var held = await UserRowLock.LoadLockedAsync(dbB, accountId, userId, ct);
            Assert.NotNull(held);
            var transitioned = await AccountLockout.RecordFailedAccessAsync(usersB, dbB, held);
            await tx.CommitAsync(ct);
            return transitioned;
        });

        Assert.True(aTransitioned);
        Assert.False(bTransitioned);
    }

    [Fact]
    public async Task Lockout_is_per_account_not_global()
    {
        var victim = await SeedUserAsync();
        var bystander = await SeedUserAsync();
        var client = factory.CreateClient();

        for (var i = 0; i < MaxAttempts; i++)
            await PostLoginAsync(client, victim, WrongPassword);
        Assert.Equal(HttpStatusCode.Unauthorized,
            (await PostLoginAsync(client, victim, TestHarness.Password)).StatusCode);

        // A different account is untouched — lockout counts failures per user.
        Assert.Equal(HttpStatusCode.OK,
            (await PostLoginAsync(client, bystander, TestHarness.Password)).StatusCode);
    }
}
