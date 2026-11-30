using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Infrastructure.Modules.Access.Identity;
using Microsoft.EntityFrameworkCore;

namespace Cluckwork.Api.IntegrationTests;

// #1443 (record 1282 decisions 9 and 12): step-up with a passkey, G9.1 to G9.3.
public sealed partial class SecondFactorLoginTests
{
    private const string StepUpPasskeyOptionsPath = StepUpPath + "/passkey-options";

    // A user with no app and one passkey, signed in with the passkey, and that
    // session's client.
    private async Task<(PasskeyUser User, HttpClient Client, string Jwt)> SignedInPasskeyUserAsync()
    {
        var user = await PasskeyUserAsync();
        var jwt = (await TestHarness.ReadTokensAsync(await SignInWithPasskeyAsync(user.Key))).AccessToken;
        return (user, factory.CreateAuthedClient(jwt), jwt);
    }

    private static async Task<Ceremony> StartStepUpPasskeyAsync(HttpClient client) =>
        await CeremonyOf(await client.PostAsync(StepUpPasskeyOptionsPath, null));

    // Decision 3 & 9: the step-up options route issues a StepUp ceremony bound
    // to the caller, listing their passkeys in allowCredentials.
    [Fact]
    public async Task StepUpPasskeyOptions_IssuesAStepUpCeremony_BoundToTheCaller()
    {
        var (user, client, _) = await SignedInPasskeyUserAsync();

        var ceremony = await StartStepUpPasskeyAsync(client);

        Assert.Equal([user.Key.Id], ceremony.Options.GetProperty("allowCredentials").EnumerateArray()
            .Select(c => c.GetProperty("id").GetString()));
        var stored = await CeremoniesAsync(db => db.PasskeyCeremonies.AsNoTracking().SingleAsync(c => c.Id == ceremony.Id));
        Assert.Equal(CeremonyPurpose.StepUp, stored.Purpose);
        Assert.Equal(user.UserId, stored.UserId);
    }
}
