using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Infrastructure.Modules.Access.Identity;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Cluckwork.Api.IntegrationTests;

// Every PasskeyCredentials operation that takes a farm runs under that farm's
// resolved tenant, as TwoFactorCredentials' enrolment does: under another
// farm's tenant it throws before it reads or writes, and the user's passkey,
// count and ceremonies stay as they were.
[Collection(SecondFactorCollection.Name)]
public sealed class SecondFactorPasskeyTenantTests(SecondFactorFactory factory) : SecondFactorTestScope(factory)
{
    [Theory]
    [InlineData("StartRegistration")]
    [InlineData("RecordUse")]
    [InlineData("Register")]
    [InlineData("List")]
    [InlineData("Rename")]
    [InlineData("Remove")]
    [InlineData("RemoveAll")]
    [InlineData("UsersWithPasskeys")]
    public async Task APasskeyOperation_UnderAnotherFarmsTenant_Throws_AndChangesNothing(string operation)
    {
        var (_, accountId, userId, _, _) = await SignedInPlainAsync(asOwner: false);
        var key = new SoftwareAuthenticator();
        await Factory.SeedPasskeyAsync(accountId, userId, key);
        var otherFarm = await Factory.SeedAccountWithUserAsync($"pk-other-{Guid.NewGuid():N}@test.local", asAdmin: false);
        var ceremoniesBefore = await CeremoniesAsync(db => db.PasskeyCeremonies.CountAsync());

        using var scope = Factory.Services.CreateScope().ResolveTenantAndActor(otherFarm, userId);
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var passkeys = scope.ServiceProvider.GetRequiredService<IPasskeyCredentials>();
        Task Run(CancellationToken ct) => operation switch
        {
            "StartRegistration" => passkeys.StartRegistrationAsync(accountId, userId, "localhost", ct),
            "RecordUse" => passkeys.RecordUseAsync(new UserPasskeyInfo(key.CredentialId, key.PublicKey,
                DateTimeOffset.UtcNow, 9, null, true, true, false, [1], "{}"u8.ToArray()), accountId, userId, ct),
            "Register" => passkeys.RegisterAsync(new ConsumedCeremony(userId, CeremonyPurpose.Registration, "{}",
                DateTimeOffset.MaxValue), accountId, userId, "{}", "Phone", "localhost", ct),
            "List" => passkeys.ListAsync(accountId, userId, ct),
            "Rename" => passkeys.RenameAsync(accountId, userId, key.CredentialId, "Renamed", ct),
            "Remove" => passkeys.RemoveAsync(accountId, userId, key.CredentialId, ct),
            "RemoveAll" => passkeys.RemoveAllAsync(accountId, userId, ct),
            "UsersWithPasskeys" => passkeys.UsersWithPasskeysAsync(accountId, ct),
            _ => throw new ArgumentOutOfRangeException(nameof(operation)),
        };

        await Assert.ThrowsAsync<InvalidOperationException>(() => TestHarness.InTransactionAsync(db, async ct =>
        {
            await Run(ct);
            return 0;
        }));

        Assert.Equal((1, 1), await Factory.PasskeyStateAsync(accountId, userId));
        var row = await Factory.WithTenantScopeAsync(accountId, d => d.UserPasskeys.AsNoTracking()
            .Where(p => p.UserId == userId).Select(p => new { p.Data.Name, p.Data.SignCount, p.Data.IsBackedUp }).SingleAsync());
        Assert.Equal(new { Name = (string?)"Seeded", SignCount = 0u, IsBackedUp = true }, row);
        Assert.Equal(ceremoniesBefore, await CeremoniesAsync(d => d.PasskeyCeremonies.CountAsync()));
    }

    // With no tenant resolved at all, a farm's operation throws the same way.
    [Fact]
    public async Task APasskeyOperation_WithNoTenantResolved_Throws_AndChangesNothing()
    {
        var (_, accountId, userId, _, _) = await SignedInPlainAsync(asOwner: false);
        await Factory.SeedPasskeyAsync(accountId, userId, new SoftwareAuthenticator());

        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var passkeys = scope.ServiceProvider.GetRequiredService<IPasskeyCredentials>();

        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            TestHarness.InTransactionAsync(db, ct => passkeys.RemoveAllAsync(accountId, userId, ct)));

        Assert.Equal((1, 1), await Factory.PasskeyStateAsync(accountId, userId));
    }
}
