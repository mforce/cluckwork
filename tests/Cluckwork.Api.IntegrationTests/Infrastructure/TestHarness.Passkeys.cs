using System.Net;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;

namespace Cluckwork.Api.IntegrationTests.Infrastructure;

// #1284: passkeys written straight to the table, with the user's count, for
// the cases that need many, need them fast, or run while passkeys are off.
internal static partial class TestHarness
{
    public static Task SeedPasskeysAsync(this CluckworkWebApplicationFactory factory, Guid accountId, Guid userId, int count) =>
        factory.WithTenantScopeAsync(accountId, async db =>
        {
            for (var i = 0; i < count; i++)
                db.UserPasskeys.Add(new IdentityUserPasskey<Guid>
                {
                    CredentialId = Guid.NewGuid().ToByteArray(),
                    UserId = userId,
                    Data = new IdentityPasskeyData
                    {
                        PublicKey = [1], Name = $"Seeded {i}", CreatedAt = DateTimeOffset.UtcNow,
                        AttestationObject = [1], ClientDataJson = "{}"u8.ToArray(),
                    },
                });
            var user = await db.Users.SingleAsync(u => u.Id == userId);
            user.PasskeyCount += count;
            await db.SaveChangesAsync();
        });

    // #1285: a passkey the authenticator can sign with, written straight to
    // the table for a factory with no registration helpers.
    public static Task SeedPasskeyAsync(this CluckworkWebApplicationFactory factory, Guid accountId, Guid userId, SoftwareAuthenticator key)
    {
        key.UserHandle = WebEncoders.Base64UrlEncode(Encoding.UTF8.GetBytes(userId.ToString()));
        return factory.WithTenantScopeAsync(accountId, async db =>
        {
            db.UserPasskeys.Add(new IdentityUserPasskey<Guid>
            {
                CredentialId = key.CredentialId,
                UserId = userId,
                Data = new IdentityPasskeyData
                {
                    PublicKey = key.PublicKey, Name = "Seeded", CreatedAt = DateTimeOffset.UtcNow,
                    IsUserVerified = true, IsBackupEligible = true, IsBackedUp = true,
                    AttestationObject = [1], ClientDataJson = "{}"u8.ToArray(),
                },
            });
            (await db.Users.SingleAsync(u => u.Id == userId)).PasskeyCount++;
            await db.SaveChangesAsync();
        });
    }

    // The user's PasskeyCount and the rows that back it.
    public static Task<(int Count, int Rows)> PasskeyStateAsync(this CluckworkWebApplicationFactory factory, Guid accountId, Guid userId) =>
        factory.WithTenantScopeAsync(accountId, async db => (
            await db.Users.Where(u => u.Id == userId).Select(u => u.PasskeyCount).SingleAsync(),
            await db.UserPasskeys.CountAsync(p => p.UserId == userId)));

    // Signs in with a passkey through the two anonymous routes and reads the
    // returned token pair.
    public static async Task<TokenPairDto> PasskeySignInAsync(
        this CluckworkWebApplicationFactory factory, SoftwareAuthenticator key)
    {
        var anonymous = factory.CreateClient(Cookieless(factory));
        using var optionsResponse = await anonymous.PostAsync("/api/v1/auth/login/passkey/options", null);
        Assert.Equal(HttpStatusCode.OK, optionsResponse.StatusCode);
        var options = await optionsResponse.Content.ReadFromJsonAsync<JsonElement>();
        var credential = JsonDocument.Parse(key.Assert(options.GetProperty("options"))).RootElement;
        using var signedIn = await anonymous.PostAsJsonAsync("/api/v1/auth/login/passkey",
            new { ceremony = options.GetProperty("ceremony").GetGuid(), credential });
        Assert.Equal(HttpStatusCode.OK, signedIn.StatusCode);
        return await ReadTokensAsync(signedIn);
    }

    // Mints a step-up grant with a passkey through the step-up options and
    // finish routes.
    public static async Task<string> PasskeyStepUpGrantAsync(
        this CluckworkWebApplicationFactory factory, string bearer, SoftwareAuthenticator key)
    {
        var client = factory.CreateAuthedClient(bearer);
        using var optionsResponse = await client.PostAsync("/api/v1/auth/step-up/passkey-options", null);
        Assert.Equal(HttpStatusCode.OK, optionsResponse.StatusCode);
        var options = await optionsResponse.Content.ReadFromJsonAsync<JsonElement>();
        var credential = JsonDocument.Parse(key.Assert(options.GetProperty("options"))).RootElement;
        using var stepUpResponse = await client.PostWithKeyAsync("/api/v1/auth/step-up", Guid.NewGuid().ToString(),
            new { passkey = new { ceremony = options.GetProperty("ceremony").GetGuid(), credential } });
        Assert.Equal(HttpStatusCode.OK, stepUpResponse.StatusCode);
        var stepUp = await stepUpResponse.Content.ReadFromJsonAsync<JsonElement>();
        return stepUp.GetProperty("token").GetString()!;
    }
}
