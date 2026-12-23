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

[Collection(SecondFactorCollection.Name)]
public sealed class EnrolledPasswordVerificationTests(SecondFactorFactory factory)
{
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task AcceptedChange_VerifiesHashesAndValidatesOnce(bool enrolled)
    {
        var email = $"count-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(email);
        var factor = enrolled ? await factory.EnrolTwoFactorAsync(email) : null;
        var userId = factor?.UserId ?? await factory.WithTenantScopeAsync(accountId,
            db => db.Users.Where(u => u.Email == email).Select(u => u.Id).SingleAsync());
        using var scope = factory.Services.CreateScope().ResolveTenantAndActor(accountId, userId, email);
        var grants = scope.ServiceProvider.GetRequiredService<IStepUpGrantService>();
        var grant = await grants.IssueAsync(accountId, userId, TestHarness.Password, factor?.RecoveryCodes[1], null);
        Assert.True(grant.IsSuccess, grant.Error.Code);
        var manager = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var hasher = new CountingPasswordHasher();
        var validator = new CountingValidator();
        manager.PasswordHasher = hasher;
        manager.PasswordValidators.Add(validator);
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var stamps = db.Users.Where(u => u.Id == userId).Select(u => new { u.SecurityStamp, u.ConcurrencyStamp });
        var before = await stamps.SingleAsync();
        var passwords = scope.ServiceProvider.GetRequiredService<IPasswordChangeService>();
        var (result, commands) = await factory.BeforeCommand.CaptureAsync(db, () => passwords.ChangeOwnPasswordAsync(
            accountId, userId, TestHarness.Password, Guid.NewGuid().ToString("N") + "aA9!", factor?.RecoveryCodes[0], null));
        Assert.True(result.IsSuccess, result.Error.Code);
        var after = await stamps.SingleAsync();
        var priorGrant = await grants.ValidateAsync(accountId, userId, grant.Value.Token);
        Assert.Multiple(
            () => Assert.False(before.SecurityStamp == after.SecurityStamp, "SecurityStamp did not rotate"),
            () => Assert.False(before.ConcurrencyStamp == after.ConcurrencyStamp, "ConcurrencyStamp did not rotate"),
            () => Assert.Equal(StepUpErrorCodes.Required, priorGrant.Error.Code));
        Assert.Equal(1, hasher.VerifyCount);
        Assert.Equal(1, hasher.HashCount);
        Assert.Equal(1, validator.Calls);
        // Enrolled: one save accepts the recovery code, one rotates the password and stamps.
        // Unenrolled: one save updates password, failed count, epoch, and stamps together.
        Assert.Equal(enrolled ? 2 : 1, commands.Sum(sql => sql.Split("UPDATE \"AspNetUsers\"", StringSplitOptions.None).Length - 1));
    }

    [Theory]
    [InlineData(true, true)]
    [InlineData(true, false)]
    [InlineData(false, true)]
    [InlineData(false, false)]
    public async Task DisabledPasswordCheck_PaysPbkdf2AndLogsOnceWithoutCharging(bool enrolled, bool correct)
    {
        var email = $"disabled-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(email);
        var factor = enrolled ? await factory.EnrolTwoFactorAsync(email) : null;
        var userId = factor?.UserId ?? await factory.WithTenantScopeAsync(accountId,
            db => db.Users.Where(u => u.Email == email).Select(u => u.Id).SingleAsync());
        using var scope = factory.Services.CreateScope().ResolveTenantAndActor(accountId, userId, email);
        var manager = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var hasher = new CountingPasswordHasher();
        manager.PasswordHasher = hasher;
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var row = await db.Users.SingleAsync(u => u.Id == userId);
        row.DisabledAt = factory.Clock.GetUtcNow();
        await db.SaveChangesAsync();
        var failures = row.AccessFailedCount;
        var events = factory.EventsFor(SecurityEvents.LoginFailed).Count;
        var result = await scope.ServiceProvider.GetRequiredService<IPasswordChangeService>().ChangeOwnPasswordAsync(
            accountId, row.Id, correct ? TestHarness.Password : Guid.NewGuid().ToString(),
            Guid.NewGuid().ToString("N") + "aA9!", factor?.RecoveryCodes[0], null);
        Assert.Equal("Users.CurrentPasswordIncorrect", result.Error.Code);
        Assert.Equal(1, hasher.VerifyCount);
        Assert.Equal(0, hasher.HashCount);
        Assert.Equal(events + 1, factory.EventsFor(SecurityEvents.LoginFailed).Count);
        await db.Entry(row).ReloadAsync();
        Assert.Equal(failures, row.AccessFailedCount);
        Assert.Null(row.LockoutEnd);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task MissingOrForeignUser_PaysPbkdf2AndLogsOnceWithoutMutatingLockout(bool foreign)
    {
        var email = $"foreign-{Guid.NewGuid():N}@test.local";
        var otherAccountId = await factory.SeedAccountWithUserAsync(email);
        var targetUserId = foreign
            ? await factory.WithTenantScopeAsync(otherAccountId,
                db => db.Users.Where(u => u.Email == email).Select(u => u.Id).SingleAsync())
            : Guid.NewGuid();
        var callerAccountId = Guid.NewGuid();
        using var scope = factory.Services.CreateScope().ResolveTenantAndActor(callerAccountId, targetUserId, email);
        var manager = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var hasher = new CountingPasswordHasher();
        manager.PasswordHasher = hasher;
        var events = factory.EventsFor(SecurityEvents.LoginFailed).Count;

        var result = await scope.ServiceProvider.GetRequiredService<IPasswordChangeService>().ChangeOwnPasswordAsync(
            callerAccountId, targetUserId, TestHarness.Password, Guid.NewGuid().ToString("N") + "aA9!", null, null);

        Assert.Equal("Users.CurrentPasswordIncorrect", result.Error.Code);
        Assert.Equal(1, hasher.VerifyCount);
        Assert.Equal(0, hasher.HashCount);
        Assert.Equal(events + 1, factory.EventsFor(SecurityEvents.LoginFailed).Count);
        if (foreign)
        {
            var row = await factory.WithTenantScopeAsync(otherAccountId,
                db => db.Users.AsNoTracking().Where(u => u.Id == targetUserId)
                    .Select(u => new { u.AccessFailedCount, u.LockoutEnd }).SingleAsync());
            Assert.Equal(0, row.AccessFailedCount);
            Assert.Null(row.LockoutEnd);
        }
    }

    [Fact]
    public async Task LockedUnenrolledUser_PaysPbkdf2AndLogsOnceWithoutRelocking()
    {
        var email = $"locked-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(email);
        var userId = await factory.WithTenantScopeAsync(accountId,
            db => db.Users.Where(u => u.Email == email).Select(u => u.Id).SingleAsync());
        using var scope = factory.Services.CreateScope().ResolveTenantAndActor(accountId, userId, email);
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var row = await db.Users.SingleAsync(u => u.Id == userId);
        row.LockoutEnd = factory.Clock.GetUtcNow().AddMinutes(15);
        await db.SaveChangesAsync();
        var manager = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var hasher = new CountingPasswordHasher();
        manager.PasswordHasher = hasher;
        var loginFailedBefore = factory.EventsFor(SecurityEvents.LoginFailed).Count;
        var lockedOutBefore = factory.EventsFor(SecurityEvents.AccountLockedOut).Count;

        var result = await scope.ServiceProvider.GetRequiredService<IPasswordChangeService>().ChangeOwnPasswordAsync(
            accountId, userId, TestHarness.Password, Guid.NewGuid().ToString("N") + "aA9!", null, null);

        Assert.Equal("Users.CurrentPasswordIncorrect", result.Error.Code);
        Assert.Equal(1, hasher.VerifyCount);
        Assert.Equal(0, hasher.HashCount);
        Assert.Equal(loginFailedBefore + 1, factory.EventsFor(SecurityEvents.LoginFailed).Count);
        Assert.Equal(lockedOutBefore, factory.EventsFor(SecurityEvents.AccountLockedOut).Count);
    }

    private sealed class CountingValidator : IPasswordValidator<ApplicationUser>
    {
        internal int Calls { get; private set; }

        public Task<IdentityResult> ValidateAsync(UserManager<ApplicationUser> manager, ApplicationUser user, string? password)
        {
            Calls++;
            return Task.FromResult(IdentityResult.Success);
        }
    }
}
