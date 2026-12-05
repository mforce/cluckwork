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
    [Fact]
    public async Task AcceptedChange_VerifiesHashesAndValidatesOnce()
    {
        var email = $"count-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(email);
        var factor = await factory.EnrolTwoFactorAsync(email);
        using var scope = factory.Services.CreateScope().ResolveTenantAndActor(accountId, factor.UserId, email);
        var grants = scope.ServiceProvider.GetRequiredService<IStepUpGrantService>();
        var grant = await grants.IssueAsync(accountId, factor.UserId, TestHarness.Password, factor.RecoveryCodes[1], null);
        Assert.True(grant.IsSuccess, grant.Error.Code);
        var manager = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var hasher = new CountingPasswordHasher();
        var validator = new CountingValidator();
        manager.PasswordHasher = hasher;
        manager.PasswordValidators.Add(validator);
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var stamps = db.Users.Where(u => u.Id == factor.UserId).Select(u => new { u.SecurityStamp, u.ConcurrencyStamp });
        var before = await stamps.SingleAsync();
        var passwords = scope.ServiceProvider.GetRequiredService<IPasswordChangeService>();
        var (result, commands) = await factory.BeforeCommand.CaptureAsync(db, () => passwords.ChangeOwnPasswordAsync(
            accountId, factor.UserId, TestHarness.Password, Guid.NewGuid().ToString("N") + "aA9!", factor.RecoveryCodes[0], null));
        Assert.True(result.IsSuccess, result.Error.Code);
        var after = await stamps.SingleAsync();
        var priorGrant = await grants.ValidateAsync(accountId, factor.UserId, grant.Value.Token);
        Assert.Multiple(
            () => Assert.False(before.SecurityStamp == after.SecurityStamp, "SecurityStamp did not rotate"),
            () => Assert.False(before.ConcurrencyStamp == after.ConcurrencyStamp, "ConcurrencyStamp did not rotate"),
            () => Assert.Equal(StepUpErrorCodes.Required, priorGrant.Error.Code));
        Assert.Equal(1, hasher.VerifyCount);
        Assert.Equal(1, hasher.HashCount);
        Assert.Equal(1, validator.Calls);
        // One Identity save accepts the recovery code, one rotates the password and stamps.
        Assert.Equal(2, commands.Sum(sql => sql.Split("UPDATE \"AspNetUsers\"", StringSplitOptions.None).Length - 1));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task DisabledPasswordCheck_LogsOnceWithoutCharging(bool correct)
    {
        var email = $"disabled-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(email);
        var factor = await factory.EnrolTwoFactorAsync(email);
        using var scope = factory.Services.CreateScope().ResolveTenantAndActor(accountId, factor.UserId, email);
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var row = await db.Users.SingleAsync(u => u.Id == factor.UserId);
        row.DisabledAt = factory.Clock.GetUtcNow();
        await db.SaveChangesAsync();
        var failures = row.AccessFailedCount;
        var events = factory.EventsFor(SecurityEvents.LoginFailed).Count;
        var result = await scope.ServiceProvider.GetRequiredService<IPasswordChangeService>().ChangeOwnPasswordAsync(
            accountId, row.Id, correct ? TestHarness.Password : Guid.NewGuid().ToString(),
            Guid.NewGuid().ToString("N"), factor.RecoveryCodes[0], null);
        Assert.Equal("Users.CurrentPasswordIncorrect", result.Error.Code);
        Assert.Equal(events + 1, factory.EventsFor(SecurityEvents.LoginFailed).Count);
        await db.Entry(row).ReloadAsync();
        Assert.Equal(failures, row.AccessFailedCount);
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
