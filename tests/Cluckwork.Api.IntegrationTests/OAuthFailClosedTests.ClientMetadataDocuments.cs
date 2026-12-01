using System.Net;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Api.IntegrationTests.SharedState;
using Cluckwork.Application.Common;
using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Domain.Modules.Farm.Contracts;
using Cluckwork.Infrastructure.Jobs;
using Cluckwork.Infrastructure.OAuth;
using Cluckwork.Infrastructure.Persistence;
using Cluckwork.Infrastructure.SharedState;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging.Abstractions;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace Cluckwork.Api.IntegrationTests;

// #1148 — a client whose client_id is the https URL of its metadata document. It is
// fetched through the scripted network (never a real host), stored as an ordinary
// application row, and from then on is connected, listed, audited, disconnected,
// switched off and purged exactly like a registered client.
public sealed partial class OAuthFailClosedTests
{
    [Fact]
    public async Task MetadataClient_ConnectsListsAuditsAndDisconnects_LikeAnyOther()
    {
        await using var metadata = await MetadataHostAsync();
        var user = await SeedAsync(Roles.Manager);
        var url = NewDocumentUrl();

        var app = await ConnectAsync(metadata.Host, user, [ReadScope], clientId: url);
        using var read = await Client(metadata.Host, app.Token).GetAsync(Probe.Read);
        var listed = await Client(metadata.Host, user.Jwt).GetFromJsonAsync<JsonElement>("/api/v1/me/connected-apps");
        using var disconnected = await DisconnectAsync(metadata.Host, user.Jwt,
            $"/api/v1/me/connected-apps?clientId={Uri.EscapeDataString(url)}");

        Assert.Equal(HttpStatusCode.OK, read.StatusCode);
        var entry = Assert.Single(listed.EnumerateArray());
        Assert.Equal(url, entry.GetProperty("clientId").GetString());
        Assert.Equal("Doc Client", entry.GetProperty("appName").GetString());
        Assert.Equal([(AuditActions.UserAppConnected, user.Id, url, ReadScope)], await ConnectionAuditAsync(user));
        Assert.Equal(HttpStatusCode.NoContent, disconnected.StatusCode);
        using var after = await Client(metadata.Host, app.Token).GetAsync(Probe.Read);
        Assert.Equal(HttpStatusCode.Unauthorized, after.StatusCode);
    }

    [Fact]
    public async Task MetadataClient_IsRefused_WhenTheFarmTurnsAppsOff()
    {
        await using var metadata = await MetadataHostAsync();
        var user = await SeedAsync(Roles.Manager);
        var app = await ConnectAsync(metadata.Host, user, [ReadScope], clientId: NewDocumentUrl());

        await SwitchConnectedAppsAsync(user, on: false);

        await AssertRefusedAsync(metadata.Host, app.Token, "Auth.ConnectedAppsOff");
    }

    // The domain is what Cluckwork checked; the name is still the app's own claim.
    [Fact]
    public async Task Consent_AndPreview_NameTheVerifiedDomain()
    {
        await using var metadata = await MetadataHostAsync();
        var user = await SeedAsync(Roles.Manager);
        var query = AuthorizeParameters(NewDocumentUrl(), NewVerifier(), ReadScope);

        using var consent = await OAuthServerTests.SendAuthorizeAsync(metadata.Host, user.Jwt, query);
        using var preview = await OAuthServerTests.SendAuthorizeAsync(metadata.Host, jwt: null, query, consent: "preview");

        var body = await consent.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("app.test", body.GetProperty("verifiedDomain").GetString());
        Assert.Equal("Doc Client", body.GetProperty("clientName").GetString());
        var anonymous = await preview.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("app.test", anonymous.GetProperty("verifiedDomain").GetString());
        Assert.Equal("Doc Client", anonymous.GetProperty("clientName").GetString());
    }

    [Fact]
    public async Task StoredCopy_IsReused_UntilItExpires()
    {
        await using var metadata = await MetadataHostAsync();
        var user = await SeedAsync(Roles.Manager);
        var url = NewDocumentUrl();

        await AskConsentAsync(metadata, user, url);
        await AskConsentAsync(metadata, user, url);
        Assert.Single(metadata.Server.Requests);

        await ExpireStoredCopyAsync(url);
        await AskConsentAsync(metadata, user, url);
        Assert.Equal(2, metadata.Server.Requests.Count);
    }

    // A refetch replaces what the stored copy allowed: the document's new redirect URI
    // works and the one it dropped no longer does.
    [Fact]
    public async Task Refetch_AppliesTheNewDocument()
    {
        await using var metadata = await MetadataHostAsync();
        var user = await SeedAsync(Roles.Manager);
        var url = NewDocumentUrl();
        await AskConsentAsync(metadata, user, url);

        const string moved = "https://client.example/moved";
        metadata.Server.Respond = metadata.Server.Serves(MetadataDocumentServer.Document(url, moved));
        await ExpireStoredCopyAsync(url);
        var query = AuthorizeParameters(url, NewVerifier(), ReadScope);
        using var old = await OAuthServerTests.SendAuthorizeAsync(metadata.Host, user.Jwt, query);
        query["redirect_uri"] = moved;
        using var updated = await OAuthServerTests.SendAuthorizeAsync(metadata.Host, user.Jwt, query);

        Assert.Equal(HttpStatusCode.BadRequest, old.StatusCode);
        Assert.Equal(HttpStatusCode.OK, updated.StatusCode);
    }

    // A request missing what this server always requires is refused before any fetch, so
    // it spends no budget and reaches no network.
    [Theory]
    [InlineData("response_type", null)]
    [InlineData("response_type", "token")]
    [InlineData("code_challenge", null)]
    [InlineData("code_challenge_method", "plain")]
    [InlineData("code_challenge_method", null)]
    public async Task MalformedRequest_IsRefused_BeforeAnyFetch(string parameter, string? value)
    {
        await using var metadata = await MetadataHostAsync();
        var query = AuthorizeParameters(NewDocumentUrl(), NewVerifier(), ReadScope);
        if (value is null) query.Remove(parameter); else query[parameter] = value;

        using var preview = await OAuthServerTests.SendAuthorizeAsync(metadata.Host, null, query, consent: "preview");

        Assert.Equal(HttpStatusCode.BadRequest, preview.StatusCode);
        Assert.Empty(metadata.Network.Resolves);
    }

    // A failed fetch or a document that breaks a rule leaves nothing behind (draft §5.2).
    [Theory]
    [InlineData(404, "application/json")]
    [InlineData(200, "text/html")]
    public async Task UnusableDocument_IsRefused_AndNotStored(int status, string contentType)
    {
        await using var metadata = await MetadataHostAsync();
        var user = await SeedAsync(Roles.Manager);
        var url = NewDocumentUrl();
        metadata.Server.Respond = metadata.Server.Serves(MetadataDocumentServer.Document(url, RedirectUri), contentType, status);

        using var response = await OAuthServerTests.SendAuthorizeAsync(
            metadata.Host, user.Jwt, AuthorizeParameters(url, NewVerifier(), ReadScope));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(Errors.InvalidRequest, await AuthorizeErrorOf(response));
        Assert.False(await StoredAsync(url), "an unusable document was stored");
    }

    // OpenIddict's own redirect URI checks still run on what is stored, as for DCR.
    [Fact]
    public async Task DocumentWithAnIssuerInItsRedirect_IsRefused_AndNotStored()
    {
        await using var metadata = await MetadataHostAsync();
        var user = await SeedAsync(Roles.Manager);
        var url = NewDocumentUrl();
        const string fixation = RedirectUri + "?iss=https%3A%2F%2Fevil.example";
        metadata.Server.Respond = metadata.Server.Serves(MetadataDocumentServer.Document(url, fixation));
        var query = AuthorizeParameters(url, NewVerifier(), ReadScope);
        query["redirect_uri"] = fixation;

        using var response = await OAuthServerTests.SendAuthorizeAsync(metadata.Host, user.Jwt, query);

        var body = await response.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("error:invalid_request", body);
        // OpenIddict's own reason, rather than the unknown-client refusal that would follow
        // if the handler let the refused document through unstored.
        Assert.Contains("Callback URIs cannot contain an \"iss\" parameter.", body);
        Assert.False(await StoredAsync(url), "a redirect carrying iss was stored");
    }

    [Fact]
    public async Task DocumentNamingAnotherClient_IsRefused_AndNotStored()
    {
        await using var metadata = await MetadataHostAsync();
        var user = await SeedAsync(Roles.Manager);
        var url = NewDocumentUrl();
        metadata.Server.Respond = metadata.Server.Serves(MetadataDocumentServer.Document(url + "x", RedirectUri));

        using var response = await OAuthServerTests.SendAuthorizeAsync(
            metadata.Host, user.Jwt, AuthorizeParameters(url, NewVerifier(), ReadScope));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.False(await StoredAsync(url), "a document naming another client was stored");
    }

    // #1294 — ChatGPT's document prefers private_key_jwt and also offers none, which is
    // the one method discovery advertises.
    [Fact]
    public async Task DocumentOfferingNone_BesideASignedAssertion_ReachesConsent()
    {
        await using var metadata = await MetadataHostAsync();
        var user = await SeedAsync(Roles.Manager);
        var url = NewDocumentUrl();
        metadata.Server.Respond = metadata.Server.Serves(MetadataDocumentServer.ChatGptDocument(url, RedirectUri));

        using var response = await OAuthServerTests.SendAuthorizeAsync(
            metadata.Host, user.Jwt, AuthorizeParameters(url, NewVerifier(), ReadScope));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("ChatGPT", (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("clientName").GetString());
    }

    [Fact]
    public async Task DocumentNotOfferingNone_IsRefused_AndNotStored()
    {
        await using var metadata = await MetadataHostAsync();
        var user = await SeedAsync(Roles.Manager);
        var url = NewDocumentUrl();
        metadata.Server.Respond = metadata.Server.Serves(
            MetadataDocumentServer.ChatGptDocument(url, RedirectUri, offered: """["private_key_jwt"]"""));

        using var response = await OAuthServerTests.SendAuthorizeAsync(
            metadata.Host, user.Jwt, AuthorizeParameters(url, NewVerifier(), ReadScope));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("error_description:token_endpoint_auth_method must be none; this server accepts public clients only.",
            await response.Content.ReadAsStringAsync());
        Assert.False(await StoredAsync(url), "a document without none was stored");
    }

    // Offering none makes the client public, never confidential: the token endpoint
    // refuses every way of authenticating one, and the same code then redeems without.
    [Theory]
    [InlineData(ClientAuthenticationMethods.ClientSecretPost, "client_secret_post")]
    [InlineData(ClientAuthenticationMethods.ClientSecretBasic, "client_secret_basic")]
    [InlineData(ClientAuthenticationMethods.PrivateKeyJwt, "client_assertion_type")]
    public async Task ClientAuthentication_AtTheTokenEndpoint_IsRefused(string method, string named)
    {
        await using var metadata = await MetadataHostAsync();
        var user = await SeedAsync(Roles.Manager);
        var url = NewDocumentUrl();
        metadata.Server.Respond = metadata.Server.Serves(MetadataDocumentServer.ChatGptDocument(url, RedirectUri));
        var verifier = NewVerifier();
        var code = await AuthorizeAsync(metadata.Host, user.Jwt, url, verifier, ReadScope);

        using var refused = await Client(metadata.Host, bearer: null).SendAsync(AuthenticatedRedeem(url, code, verifier, method));

        var body = await refused.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(Errors.InvalidClient, body.GetProperty("error").GetString());
        Assert.Contains(named, body.GetProperty("error_description").GetString());
        using var redeemed = await RedeemAsync(metadata.Host, url, code, verifier);
        Assert.Equal(HttpStatusCode.OK, redeemed.StatusCode);
    }

    private static HttpRequestMessage AuthenticatedRedeem(string clientId, string code, string verifier, string method)
    {
        var form = new Dictionary<string, string>
        {
            ["grant_type"] = GrantTypes.AuthorizationCode,
            ["client_id"] = clientId,
            ["code"] = code,
            ["redirect_uri"] = RedirectUri,
            ["code_verifier"] = verifier,
        };
        var request = new HttpRequestMessage(HttpMethod.Post, "/api/v1/oauth/token");
        switch (method)
        {
            case ClientAuthenticationMethods.ClientSecretPost:
                form["client_secret"] = "guessed";
                break;
            case ClientAuthenticationMethods.ClientSecretBasic:
                request.Headers.Authorization = new AuthenticationHeaderValue("Basic",
                    Convert.ToBase64String(Encoding.ASCII.GetBytes($"{Uri.EscapeDataString(clientId)}:guessed")));
                break;
            case ClientAuthenticationMethods.PrivateKeyJwt:
                form["client_assertion_type"] = ClientAssertionTypes.JwtBearer;
                form["client_assertion"] = SignedAssertion(clientId);
                break;
        }
        request.Content = new FormUrlEncodedContent(form);
        return request;
    }

    // An RFC 7523 assertion signed with a key the client never published.
    private static string SignedAssertion(string clientId)
    {
        using var key = RSA.Create(2048);
        var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        var signingInput = Base64Url(JsonSerializer.SerializeToUtf8Bytes(new { alg = "RS256", typ = "JWT" })) + "." +
            Base64Url(JsonSerializer.SerializeToUtf8Bytes(new
            {
                iss = clientId, sub = clientId, aud = "https://localhost/api/v1/oauth/token",
                jti = Guid.NewGuid().ToString("N"), iat = now, exp = now + 300,
            }));
        var signature = key.SignData(Encoding.ASCII.GetBytes(signingInput), HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        return signingInput + "." + Base64Url(signature);
    }

    // A URL that keeps failing is not fetched more than its budget allows, however often
    // the authorization request is repeated.
    [Fact]
    public async Task FailingUrl_IsFetchedOnlyWithinItsBudget()
    {
        await using var metadata = await MetadataHostAsync(counterClock: new FakeTimeProvider());
        var user = await SeedAsync(Roles.Manager);
        var url = NewDocumentUrl();
        metadata.Server.Respond = metadata.Server.Serves("", status: 500);
        var query = AuthorizeParameters(url, NewVerifier(), ReadScope);

        string? last = null;
        for (var attempt = 0; attempt <= ClientMetadataDocuments.PerUrlBudget.Limit; attempt++)
        {
            using var response = await OAuthServerTests.SendAuthorizeAsync(metadata.Host, user.Jwt, query);
            last = await AuthorizeErrorOf(response);
        }

        Assert.Equal(ClientMetadataDocuments.PerUrlBudget.Limit, metadata.Server.Requests.Count);
        Assert.Equal(Errors.TemporarilyUnavailable, last);
    }

    // Many different URLs share one budget, so the server cannot be made to hit hosts fast.
    [Fact]
    public async Task ManyUrls_ShareOneGlobalBudget()
    {
        await using var metadata = await MetadataHostAsync();
        metadata.Server.Respond = metadata.Server.Serves("", status: 404);
        using var fetcher = metadata.Network.Fetcher();
        var resolver = BudgetResolver(metadata, fetcher);

        var outcomes = new List<string>();
        for (var i = 0; i <= ClientMetadataDocuments.GlobalBudget.Limit; i++)
            outcomes.Add((await resolver.EnsureFreshAsync(NewDocumentUrl(), CancellationToken.None)).Error.Code);

        Assert.Equal(ClientMetadataDocuments.GlobalBudget.Limit, metadata.Server.Requests.Count);
        Assert.All(outcomes[..^1], code => Assert.Equal(Errors.InvalidRequest, code));
        Assert.Equal(Errors.TemporarilyUnavailable, outcomes[^1]);
    }

    // Strangers can drain their global budget, but an app someone approved spends a budget
    // of its own: its expired copy is still refreshed, never served. A stored copy nobody
    // approved, and an unknown URL, are refused.
    [Fact]
    public async Task ApprovedApp_IsRefreshed_PastADrainedGlobalBudget()
    {
        await using var metadata = await MetadataHostAsync();
        var user = await SeedAsync(Roles.Manager);
        var approved = NewDocumentUrl();
        var unapproved = NewDocumentUrl();
        var served = new[] { new Uri(approved).AbsolutePath, new Uri(unapproved).AbsolutePath };
        metadata.Server.Respond = context => served.Contains(context.Request.Path.Value)
            ? metadata.Server.Serves(MetadataDocumentServer.Document("https://app.test" + context.Request.Path, RedirectUri))(context)
            : metadata.Server.Serves("", status: 404)(context);
        await ConnectAsync(metadata.Host, user, [ReadScope], clientId: approved);
        await AskConsentAsync(metadata, user, unapproved);
        await ExpireStoredCopyAsync(approved);
        await ExpireStoredCopyAsync(unapproved);
        using var fetcher = metadata.Network.Fetcher();
        var resolver = BudgetResolver(metadata, fetcher);
        for (var i = 0; i < ClientMetadataDocuments.GlobalBudget.Limit; i++)
            await resolver.EnsureFreshAsync(NewDocumentUrl(), CancellationToken.None);
        var fetchedBefore = metadata.Server.Requests.Count;

        var refreshed = await resolver.EnsureFreshAsync(approved, CancellationToken.None);
        var notApproved = await resolver.EnsureFreshAsync(unapproved, CancellationToken.None);
        var unknown = await resolver.EnsureFreshAsync(NewDocumentUrl(), CancellationToken.None);

        Assert.True(refreshed.IsSuccess, "an approved app was refused while strangers drained the global budget");
        Assert.Equal(fetchedBefore + 1, metadata.Server.Requests.Count);
        Assert.Equal(Errors.TemporarilyUnavailable, notApproved.Error.Code);
        Assert.Equal(Errors.TemporarilyUnavailable, unknown.Error.Code);
    }

    // The publisher took the document down after its copy expired. Each request's refetch
    // fails and spends the URL's budget; once it is spent, the expired copy must still be
    // refused, or anyone could revive the redirect URIs it allowed.
    [Fact]
    public async Task RemovedDocument_IsNotRevived_ByDrainingTheBudget()
    {
        await using var metadata = await MetadataHostAsync(counterClock: new FakeTimeProvider());
        var user = await SeedAsync(Roles.Manager);
        var url = NewDocumentUrl();
        await AskConsentAsync(metadata, user, url);
        await ExpireStoredCopyAsync(url);
        metadata.Server.Respond = metadata.Server.Serves("", status: 404);
        var query = AuthorizeParameters(url, NewVerifier(), ReadScope);

        // The first fetch, which stored the copy, spent one unit of this URL's budget.
        for (var attempt = 1; attempt < ClientMetadataDocuments.PerUrlBudget.Limit; attempt++)
        {
            using var refused = await OAuthServerTests.SendAuthorizeAsync(metadata.Host, null, query, consent: "preview");
            Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        }
        using var drained = await OAuthServerTests.SendAuthorizeAsync(metadata.Host, user.Jwt, query);

        Assert.Equal(ClientMetadataDocuments.PerUrlBudget.Limit, metadata.Server.Requests.Count);
        Assert.Equal(HttpStatusCode.BadRequest, drained.StatusCode);
        Assert.Equal(Errors.TemporarilyUnavailable, await AuthorizeErrorOf(drained));
    }

    // Two first requests race to store the same document and arrive together; both
    // proceed and one row stays. Which conflict the loser meets depends on timing.
    [Fact]
    public async Task ConcurrentFirstRequests_StoreOneRow()
    {
        await using var metadata = await MetadataHostAsync();
        var user = await SeedAsync(Roles.Manager);
        var url = NewDocumentUrl();
        var arrived = 0;
        var bothArrived = new TaskCompletionSource();
        var serve = metadata.Server.Respond;
        metadata.Server.Respond = async context =>
        {
            if (Interlocked.Increment(ref arrived) == 2) bothArrived.TrySetResult();
            await bothArrived.Task.WaitAsync(TimeSpan.FromSeconds(10));
            await serve(context);
        };
        var query = AuthorizeParameters(url, NewVerifier(), ReadScope);

        var responses = await Task.WhenAll(
            OAuthServerTests.SendAuthorizeAsync(metadata.Host, user.Jwt, query),
            OAuthServerTests.SendAuthorizeAsync(metadata.Host, user.Jwt, query));

        Assert.All(responses, response => Assert.Equal(HttpStatusCode.OK, response.StatusCode));
        Assert.Equal(1, await factory.WithTenantScopeAsync(user.AccountId, db =>
            db.OAuthApplications.CountAsync(application => application.ClientId == url)));
        foreach (var response in responses) response.Dispose();
    }

    // The race above reaches the database's answer only on some schedules, so the
    // discriminator is pinned directly: the client id's unique index is a concurrent copy,
    // and a unique violation on any other constraint is not swallowed.
    [Fact]
    public void IsClientIdConflict_AcceptsOnlyTheClientIdIndex()
    {
        static DbUpdateException Failure(string sqlState, string constraint) => new(
            "failed",
            new Npgsql.PostgresException(
                "duplicate", "ERROR", "ERROR", sqlState,
                "detail", "hint", 0, 0, "query", "where", "public", "OpenIddictApplications",
                "ClientId", "text", constraint, "file", "1", "routine"));

        Assert.True(ClientMetadataDocuments.IsClientIdConflict(
            Failure(Npgsql.PostgresErrorCodes.UniqueViolation, "IX_OpenIddictApplications_ClientId")));
        Assert.False(ClientMetadataDocuments.IsClientIdConflict(
            Failure(Npgsql.PostgresErrorCodes.UniqueViolation, "PK_OpenIddictApplications")));
        Assert.False(ClientMetadataDocuments.IsClientIdConflict(
            Failure(Npgsql.PostgresErrorCodes.ForeignKeyViolation, "IX_OpenIddictApplications_ClientId")));
    }

    // Both requests read no row; the first stores its copy before the second's document
    // arrives, so OpenIddict refuses the second's insert as a duplicate client id. The
    // second must use the stored copy, not refuse a valid client.
    [Fact]
    public async Task SecondRequest_MeetingTheFirstsCopy_UsesIt()
    {
        await using var metadata = await MetadataHostAsync();
        var user = await SeedAsync(Roles.Manager);
        var url = NewDocumentUrl();
        var arrived = 0;
        var bothArrived = new TaskCompletionSource();
        var releaseSecond = new TaskCompletionSource();
        var serve = metadata.Server.Respond;
        metadata.Server.Respond = async context =>
        {
            var order = Interlocked.Increment(ref arrived);
            if (order == 2) bothArrived.TrySetResult();
            await bothArrived.Task.WaitAsync(TimeSpan.FromSeconds(10));
            if (order == 2) await releaseSecond.Task.WaitAsync(TimeSpan.FromSeconds(10));
            await serve(context);
        };
        var query = AuthorizeParameters(url, NewVerifier(), ReadScope);

        var first = OAuthServerTests.SendAuthorizeAsync(metadata.Host, user.Jwt, query);
        var second = OAuthServerTests.SendAuthorizeAsync(metadata.Host, user.Jwt, query);
        await bothArrived.Task.WaitAsync(TimeSpan.FromSeconds(10));
        var waited = System.Diagnostics.Stopwatch.StartNew();
        while (!await StoredAsync(url))
        {
            Assert.True(waited.Elapsed < TimeSpan.FromSeconds(10), "the first request never stored its copy");
            await Task.Delay(20);
        }
        releaseSecond.SetResult();
        using var firstResponse = await first;
        using var secondResponse = await second;

        Assert.Equal(HttpStatusCode.OK, firstResponse.StatusCode);
        Assert.Equal(HttpStatusCode.OK, secondResponse.StatusCode);
        Assert.Equal(2, metadata.Server.Requests.Count);
    }

    // As above, but the second request fetched a different version that OpenIddict refuses
    // for more than the duplicate: an iss parameter in one of its redirect URIs. The first
    // request's valid copy must not excuse it.
    [Fact]
    public async Task SecondRequest_WithAnInvalidDocument_IsRefused_DespiteTheFirstsCopy()
    {
        await using var metadata = await MetadataHostAsync();
        var user = await SeedAsync(Roles.Manager);
        var url = NewDocumentUrl();
        var valid = MetadataDocumentServer.Document(url, RedirectUri);
        var invalid = $$"""{"client_id":"{{url}}","client_name":"Doc Client","redirect_uris":["{{RedirectUri}}","{{RedirectUri}}?iss=https%3A%2F%2Fevil.example"]}""";
        var arrived = 0;
        var bothArrived = new TaskCompletionSource();
        var releaseSecond = new TaskCompletionSource();
        metadata.Server.Respond = async context =>
        {
            var order = Interlocked.Increment(ref arrived);
            if (order == 2) bothArrived.TrySetResult();
            await bothArrived.Task.WaitAsync(TimeSpan.FromSeconds(10));
            if (order == 2) await releaseSecond.Task.WaitAsync(TimeSpan.FromSeconds(10));
            await metadata.Server.Serves(order == 1 ? valid : invalid)(context);
        };
        var query = AuthorizeParameters(url, NewVerifier(), ReadScope);

        var first = OAuthServerTests.SendAuthorizeAsync(metadata.Host, user.Jwt, query);
        var second = OAuthServerTests.SendAuthorizeAsync(metadata.Host, user.Jwt, query);
        await bothArrived.Task.WaitAsync(TimeSpan.FromSeconds(10));
        var waited = System.Diagnostics.Stopwatch.StartNew();
        while (!await StoredAsync(url))
        {
            Assert.True(waited.Elapsed < TimeSpan.FromSeconds(10), "the first request never stored its copy");
            await Task.Delay(20);
        }
        releaseSecond.SetResult();
        using var firstResponse = await first;
        using var secondResponse = await second;
        // Whichever request reached the server first fetched the valid version.
        var (stored, refused) = firstResponse.StatusCode == HttpStatusCode.OK
            ? (firstResponse, secondResponse) : (secondResponse, firstResponse);

        Assert.Equal(HttpStatusCode.OK, stored.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        Assert.Contains("Callback URIs cannot contain an \"iss\" parameter.", await refused.Content.ReadAsStringAsync());
    }

    // A document URL is stored as an application's ClientId and audited as the connected
    // app's id. A column narrower than the cap would turn a valid URL into a failed insert.
    [Fact]
    public async Task MetadataUrlCap_FitsEveryColumnThatStoresIt()
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var model = scope.ServiceProvider.GetRequiredService<AppDbContext>().Model;

        var clientId = model.FindEntityType(typeof(OpenIddict.EntityFrameworkCore.Models.OpenIddictEntityFrameworkCoreApplication<Guid>))!
            .FindProperty("ClientId")!.GetMaxLength();
        var audited = model.FindEntityType(typeof(Cluckwork.Domain.Auditing.AuditEvent))!
            .FindProperty("ConnectedAppClientId")!.GetMaxLength();

        Assert.True(clientId >= ClientMetadata.MaxDocumentUrlLength, $"OpenIddict's ClientId holds {clientId}");
        Assert.True(audited >= ClientMetadata.MaxDocumentUrlLength, $"the audit column holds {audited}");
    }

    [Fact]
    public async Task Discovery_AdvertisesMetadataDocuments()
    {
        await using var metadata = await MetadataHostAsync();

        var discovery = await Client(metadata.Host, bearer: null)
            .GetFromJsonAsync<JsonElement>("/.well-known/oauth-authorization-server");

        Assert.True(discovery.TryGetProperty("client_id_metadata_document_supported", out var supported)
            && supported.GetBoolean(), "discovery does not advertise metadata documents");
    }

    // A deployment without outbound https turns them off: discovery stops offering them,
    // nothing is fetched, and a copy stored earlier stops working too.
    [Fact]
    public async Task TurnedOff_NeitherAdvertisesNorFetches()
    {
        await using var on = await MetadataHostAsync();
        var user = await SeedAsync(Roles.Manager);
        var url = NewDocumentUrl();
        await AskConsentAsync(on, user, url);
        await using var off = await MetadataHostAsync(enabled: false);

        var discovery = await Client(off.Host, bearer: null)
            .GetFromJsonAsync<JsonElement>("/.well-known/oauth-authorization-server");
        using var response = await OAuthServerTests.SendAuthorizeAsync(
            off.Host, user.Jwt, AuthorizeParameters(url, NewVerifier(), ReadScope));

        Assert.False(discovery.TryGetProperty("client_id_metadata_document_supported", out _));
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Empty(off.Network.Resolves);
    }

    // An unapproved metadata client is purged like an unapproved registration; the next
    // request simply fetches it again.
    [Fact]
    public async Task UnapprovedMetadataClient_IsPurged_AndFetchedAgainOnNextUse()
    {
        await using var metadata = await MetadataHostAsync();
        var user = await SeedAsync(Roles.Manager);
        var url = NewDocumentUrl();
        await AskConsentAsync(metadata, user, url);

        await AgeMetadataClientAsync(url, OAuthPurgeSweep.UnapprovedWindow + TimeSpan.FromHours(1));
        await using (var scope = metadata.Host.Services.CreateAsyncScope())
            await scope.ServiceProvider.GetRequiredService<IOAuthPurge>().PurgeAsync(
                DateTimeOffset.UtcNow - OAuthPurgeSweep.PruneRetention, OAuthPurgeSweep.UnapprovedWindow, CancellationToken.None);
        Assert.False(await StoredAsync(url), "the purge kept an unapproved metadata client");

        await AskConsentAsync(metadata, user, url);
        Assert.True(await StoredAsync(url), "the next request did not fetch the document again");
    }

    private sealed class MetadataHost(WebApplicationFactory<Program> host, MetadataDocumentServer server, FakeNetwork network)
        : IAsyncDisposable
    {
        public WebApplicationFactory<Program> Host => host;
        public MetadataDocumentServer Server => server;
        public FakeNetwork Network => network;

        public async ValueTask DisposeAsync()
        {
            await host.DisposeAsync();
            await server.DisposeAsync();
        }
    }

    // Serves a valid document for whichever path is asked, redirecting to RedirectUri.
    // A test that drains a budget passes counterClock, for the same reason as BudgetResolver.
    private async Task<MetadataHost> MetadataHostAsync(bool enabled = true, FakeTimeProvider? counterClock = null)
    {
        var server = await MetadataDocumentServer.StartAsync();
        server.Respond = context => server.Serves(
            MetadataDocumentServer.Document("https://app.test" + context.Request.Path, RedirectUri))(context);
        var network = new FakeNetwork(server);
        var host = Host().WithWebHostBuilder(builder =>
        {
            builder.UseSetting("OAuth:ClientMetadata:Enabled", enabled.ToString());
            builder.ConfigureTestServices(services =>
            {
                services.AddSingleton(_ => network.Fetcher());
                if (counterClock is null) return;
                services.RemoveAll<IFixedWindowCounter>();
                services.AddSingleton<IFixedWindowCounter>(new InProcessFixedWindowCounter(counterClock));
            });
        });
        return new MetadataHost(host, server, network);
    }

    // OpenIddict answers an authorization request it cannot send back to the client in
    // plain text, one "name:value" line per parameter.
    private static async Task<string?> AuthorizeErrorOf(HttpResponseMessage response) =>
        (await response.Content.ReadAsStringAsync()).Split('\n')
            .FirstOrDefault(line => line.StartsWith("error:", StringComparison.Ordinal))?["error:".Length..].Trim();

    // The budgets are fixed minutes on the wall clock, so a drain that crosses a minute
    // boundary starts them over. The counter's clock stands still instead; expiry still
    // reads the real one.
    private static ClientMetadataDocuments BudgetResolver(MetadataHost metadata, ClientMetadataFetcher fetcher) =>
        new(new ClientMetadataOptions(), metadata.Host.Services.GetRequiredService<IServiceScopeFactory>(),
            fetcher, new InProcessFixedWindowCounter(new FakeTimeProvider()), TimeProvider.System, NullLogger<ClientMetadataDocuments>.Instance);

    private static string NewDocumentUrl() => $"https://app.test/{Guid.NewGuid():N}/client.json";

    private static async Task AskConsentAsync(MetadataHost metadata, SeededUser user, string url)
    {
        using var response = await OAuthServerTests.SendAuthorizeAsync(
            metadata.Host, user.Jwt, AuthorizeParameters(url, NewVerifier(), ReadScope));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    private async Task<bool> StoredAsync(string url)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().OAuthApplications
            .AnyAsync(application => application.ClientId == url);
    }

    private async Task ExpireStoredCopyAsync(string url)
    {
        var expiredAt = (DateTimeOffset.UtcNow - TimeSpan.FromMinutes(1)).ToUnixTimeSeconds();
        await using var scope = factory.Services.CreateAsyncScope();
        var updated = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.ExecuteSqlInterpolatedAsync(
            $$"""UPDATE "OpenIddictApplications" SET "Properties" = '{"cimd_expires_at":' || {{expiredAt}} || '}' WHERE "ClientId" = {{url}}""");
        Assert.Equal(1, updated);
    }

    // As OAuthPurgeTests ages a registration: the #819 trigger keeps CreatedAtUtc, so it
    // is switched off inside one transaction.
    private async Task AgeMetadataClientAsync(string url, TimeSpan age)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();
        await db.Database.ExecuteSqlRawAsync(
            """ALTER TABLE "OpenIddictApplications" DISABLE TRIGGER "TR_OpenIddictApplications_BusinessRecordTimestamps";""");
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"""UPDATE "OpenIddictApplications" SET "CreatedAtUtc" = now() - {age} WHERE "ClientId" = {url}""");
        await db.Database.ExecuteSqlRawAsync(
            """ALTER TABLE "OpenIddictApplications" ENABLE TRIGGER "TR_OpenIddictApplications_BusinessRecordTimestamps";""");
        await transaction.CommitAsync();
    }
}
