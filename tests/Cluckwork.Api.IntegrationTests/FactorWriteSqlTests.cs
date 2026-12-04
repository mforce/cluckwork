using System.Text.Json;
using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Application.Modules.Access.Users;
using Cluckwork.Domain.Common;
using Cluckwork.Infrastructure.Modules.Access.Identity;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit.Abstractions;

namespace Cluckwork.Api.IntegrationTests;

[Collection(SecondFactorCollection.Name)]
public sealed class FactorWriteSqlTests(SecondFactorFactory factory, ITestOutputHelper output)
{
    [Fact]
    public async Task AuthenticatorWrites_LoadTheLockedUserOncePerOperation()
    {
        var (accountId, userId, epoch) = await SeedAsync();
        var start = await CaptureAsync(accountId, userId, sp =>
            sp.GetRequiredService<IUserFactorManagementService>().StartTwoFactorEnrolmentAsync(accountId, userId, epoch));
        var code = TotpMatcher.Compute(TotpMatcher.DecodeBase32(start.Key), TotpMatcher.StepAt(factory.Clock.GetUtcNow()));
        await CaptureAsync(accountId, userId, sp =>
            sp.GetRequiredService<IUserFactorManagementService>().ConfirmTwoFactorEnrolmentAsync(accountId, userId, code.ToString("D6")));
        await CaptureAsync(accountId, userId, sp =>
            sp.GetRequiredService<IUserFactorManagementService>().RegenerateRecoveryCodesAsync(accountId, userId, epoch + 1));
        await CaptureAsync(accountId, userId, sp =>
            sp.GetRequiredService<IUserFactorManagementService>().TurnOffTwoFactorAsync(accountId, userId, epoch + 1, keepLastFactor: false));
    }

    [Fact]
    public async Task PasskeyWrites_LoadTheLockedUserOncePerOperation()
    {
        var (accountId, userId, epoch) = await SeedAsync();
        using var scope = factory.Services.CreateScope().ResolveTenantAndActor(accountId, userId);
        var options = await scope.ServiceProvider.GetRequiredService<IPasskeyService>()
            .StartPasskeyRegistrationAsync(accountId, userId, "localhost");
        using var json = JsonDocument.Parse(options.OptionsJson);
        var key = new SoftwareAuthenticator();
        var credential = key.Attest(json.RootElement);
        var registered = await CaptureAsync(accountId, userId, sp => sp.GetRequiredService<IPasskeyService>()
            .RegisterPasskeyAsync(accountId, userId, epoch, options.Ceremony, credential, "Phone", "localhost"));
        Assert.NotNull(registered.Tokens);
        await CaptureAsync(accountId, userId, sp => sp.GetRequiredService<IPasskeyService>()
            .RemovePasskeyAsync(accountId, userId, epoch + 1, key.CredentialId, keepLastFactor: false));
    }

    private async Task<(Guid, Guid, int)> SeedAsync()
    {
        var email = $"lock-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(email);
        var user = await factory.WithTenantScopeAsync(accountId, db => db.Users.Where(u => u.Email == email)
            .Select(u => new { u.Id, u.CredentialEpoch }).SingleAsync());
        return (accountId, user.Id, user.CredentialEpoch);
    }

    private async Task<T> CaptureAsync<T>(Guid accountId, Guid userId, Func<IServiceProvider, Task<Result<T>>> write)
    {
        using var scope = factory.Services.CreateScope().ResolveTenantAndActor(accountId, userId);
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var (result, commands) = await factory.BeforeCommand.CaptureAsync(db, () => write(scope.ServiceProvider));
        Assert.True(result.IsSuccess, result.Error.Code);
        var rowLock = Assert.Single(commands, sql => sql.Contains("FOR NO KEY UPDATE", StringComparison.Ordinal));
        Assert.Contains("\"AccountId\"", rowLock);
        Assert.Contains("\"Id\"", rowLock);
        var reads = commands.Where(sql => sql.StartsWith("SELECT", StringComparison.Ordinal)
            && sql.Contains("FROM \"AspNetUsers\"", StringComparison.Ordinal)
            && sql.Contains("\"PasswordHash\"", StringComparison.Ordinal)).ToList();
        output.WriteLine(rowLock);
        foreach (var sql in reads) output.WriteLine(sql);
        Assert.Single(reads);
        return result.Value;
    }
}
