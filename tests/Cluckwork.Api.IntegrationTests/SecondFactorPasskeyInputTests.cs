using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.Json.Nodes;
using Cluckwork.Api.IntegrationTests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Cluckwork.Api.IntegrationTests;

// #1284: what a finish refuses in the browser's credential and at the origin.
[Collection(SecondFactorCollection.Name)]
public sealed class SecondFactorPasskeyInputTests(SecondFactorFactory factory) : SecondFactorTestScope(factory)
{
    // The finish refuses a credential that holds \u0000 anywhere, with the one
    // body, and the ceremony stays spent. The transports case guards the
    // jsonb column, where Postgres would answer 409; the attachment case,
    // which is never stored, pins that the refusal covers the whole credential.
    private async Task AssertANulInThePasskeyCredentialIsRefusedAsync(Action<JsonNode> addNul)
    {
        var (_, accountId, userId, client, _) = await SignedInPlainAsync(asOwner: false);
        var grant = await GrantOf(await StepUpAsync(client, TestHarness.Password));
        var ceremony = await StartPasskeyAsync(client);
        var credential = JsonNode.Parse(new SoftwareAuthenticator().Attest(ceremony.Options))!;
        addNul(credential);

        var response = await FinishPasskeyAsync(client, grant, ceremony.Id, credential.ToJsonString());

        Assert.Equal((HttpStatusCode.BadRequest, "Auth.PasskeyRefused"), await TitleOf(response));
        Assert.Equal((0, 0), await Factory.PasskeyStateAsync(accountId, userId));
        Assert.False(await CeremonyExistsAsync(ceremony.Id), "a refused finish left its ceremony");
    }

    [Fact]
    public Task ANulInThePasskeyTransports_IsRefused() =>
        AssertANulInThePasskeyCredentialIsRefusedAsync(credential => credential["response"]!["transports"] = new JsonArray("internal\0"));

    [Fact]
    public Task ANulInThePasskeyAttachment_IsRefused() =>
        AssertANulInThePasskeyCredentialIsRefusedAsync(credential => credential["authenticatorAttachment"] = "plat\0form");

    // Decision 5: with two origins configured, a create whose client origin is
    // the other configured origin, not the request's own host, is refused; the
    // request's own origin registers, and the list shows its address.
    [Fact]
    public async Task APasskeyMadeAtTheOtherConfiguredOrigin_IsRefused()
    {
        using var twoOrigins = Factory.WithWebHostBuilder(builder => builder.UseSetting("Passkeys:Origins:1", "https://cluckwork.test"));
        var (_, accountId, userId, _, session) = await SignedInPlainAsync(asOwner: false);
        var client = twoOrigins.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session.AccessToken);
        var other = await StartPasskeyAsync(client);
        var own = await StartPasskeyAsync(client);

        var atOther = await FinishPasskeyAsync(client, await GrantOf(await StepUpAsync(client, TestHarness.Password)),
            other.Id, new SoftwareAuthenticator().Attest(other.Options, origin: "https://cluckwork.test"));
        var atOwn = await FinishPasskeyAsync(client, await GrantOf(await StepUpAsync(client, TestHarness.Password)),
            own.Id, new SoftwareAuthenticator().Attest(own.Options));

        Assert.Equal((HttpStatusCode.BadRequest, "Auth.PasskeyRefused"), await TitleOf(atOther));
        Assert.Equal(HttpStatusCode.OK, atOwn.StatusCode);
        Assert.Equal("https://localhost",
            (await atOwn.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("passkey").GetProperty("address").GetString());
        Assert.Equal((1, 1), await Factory.PasskeyStateAsync(accountId, userId));
    }

    // Registration whose attestation JSON carries "transports": null stores an
    // empty array rather than JSON null, so Identity 10.0.16's GetPasskeysAsync
    // projection succeeds on subsequent ceremony starts (dotnet/efcore#38454).
    [Fact]
    public async Task APasskeyWithNullTransports_StoresEmptyArray_AndSubsequentCeremonyStartReturnsOk()
    {
        var (_, accountId, userId, client, _) = await SignedInPlainAsync(asOwner: false);
        var grant = await GrantOf(await StepUpAsync(client, TestHarness.Password));
        var ceremony = await StartPasskeyAsync(client);
        var credential = JsonNode.Parse(new SoftwareAuthenticator().Attest(ceremony.Options))!;
        credential["response"]!["transports"] = null;

        var registered = await FinishPasskeyAsync(client, grant, ceremony.Id, credential.ToJsonString());

        Assert.Equal(HttpStatusCode.OK, registered.StatusCode);

        var storedTransports = await Factory.WithTenantScopeAsync(accountId, db =>
            db.Database.SqlQuery<string>(
                $"""SELECT ("Data" -> 'Transports')::text AS "Value" FROM "AspNetUserPasskeys" WHERE "UserId" = {userId}""")
                .SingleAsync());
        Assert.Equal("[]", storedTransports);

        // Registering a first factor rotates the session; use the replacement token.
        var body = await registered.Content.ReadFromJsonAsync<JsonElement>();
        var authed = Factory.CreateAuthedClient(body.GetProperty("accessToken").GetString()!);
        var stepUpOptions = await authed.PostAsync(StepUpPasskeyOptionsPath, null);
        Assert.Equal(HttpStatusCode.OK, stepUpOptions.StatusCode);
    }
}
