using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text.Json;
using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Application.Common;
using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Access.Users;
using Cluckwork.Infrastructure.Modules.Access.Identity;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace Cluckwork.Api.IntegrationTests;

// #1278: the login code step for an enrolled user (#1274 "What a caller sees").
[Collection(SecondFactorCollection.Name)]
public sealed class SecondFactorPasswordLoginTests(SecondFactorFactory factory) : SecondFactorTestScope(factory)
{
    [Fact]
    public async Task AnEnrolledUser_SignsInWithTheirAuthenticatorCode()
    {
        var (email, factor) = await SeedEnrolledAsync();

        var response = await Factory.LoginWithSecondFactorAsync(email);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var tokens = await TestHarness.ReadTokensAsync(response);
        Assert.False(string.IsNullOrEmpty(tokens.AccessToken));
        Assert.False(string.IsNullOrEmpty(tokens.RefreshToken));
        Assert.Equal(1, (await CountersAsync(factor)).SignIns);
    }

    // #1626 (r1 F1): an enrolled password step commits a weak-hash upgrade
    // before issuing the challenge so the rotated security stamp persists for
    // step 2.
    [Fact]
    public async Task EnrolledLogin_CommitsItsRehashBeforeIssuingAUsableChallenge()
    {
        var (email, factor) = await SeedEnrolledAsync();
        var oldHash = await SeedWeakHashAsync(factor);

        var pending = await Factory.PasswordStepAsync(email);

        using (var scope = Factory.Services.CreateScope())
        {
            var user = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users.AsNoTracking()
                .SingleAsync(candidate => candidate.Id == factor.UserId);
            Assert.NotEqual(oldHash, user.PasswordHash);
            Assert.Equal(PasswordVerificationResult.Success, scope.ServiceProvider
                .GetRequiredService<IPasswordHasher<ApplicationUser>>()
                .VerifyHashedPassword(user, user.PasswordHash!, TestHarness.Password));
        }

        var completed = await PostCodeAsync(pending.Challenge, CodeAt(factor, 1));
        Assert.Equal(HttpStatusCode.OK, completed.StatusCode);
    }

    // G3.1
    [Fact]
    public async Task ACorrectPassword_ForAnEnrolledUser_MintsNothing_AndIsNotAFailedLogin()
    {
        var (email, factor) = await SeedEnrolledAsync();
        Factory.Sink.Events.Clear();

        var response = await Factory.TryLoginAsync(email, TestHarness.Password);

        var pending = await TestHarness.ReadPendingLoginAsync(response);
        Assert.False(response.Headers.Contains("Set-Cookie"), "the pending answer set a cookie");
        var body = await TestHarness.ReadProblemAsync(response);
        Assert.False(body.TryGetProperty("accessToken", out _), "the pending answer carried an access token");
        Assert.NotEmpty(pending.Challenge);
        Assert.Equal(0, await RefreshRowsAsync(factor));
        Assert.Empty(Factory.EventsFor(SecurityEvents.LoginFailed));
    }

    // G3.2: three barriers, each with its own case.
    [Fact]
    public async Task TheChallenge_IsRefusedAsABearerOnEveryAuthorizedRoute()
    {
        var (email, _) = await SeedEnrolledAsync();
        var pending = await Factory.PasswordStepAsync(email);
        var client = Factory.CreateClient(TestHarness.Cookieless(Factory));
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", pending.Challenge);

        var routes = AuthorizedRoutes();
        Assert.True(routes.Count >= 50, $"the walk found {routes.Count} authorized routes, below its floor of 50");
        Assert.Contains(routes, route => route.Path == "/mcp");
        var admitted = new List<string>();
        foreach (var (method, path) in routes)
        {
            using var request = new HttpRequestMessage(new HttpMethod(method), path);
            if (method != "GET") request.Content = JsonContent.Create(new { });
            using var response = await client.SendAsync(request);
            if (response.StatusCode != HttpStatusCode.Unauthorized) admitted.Add($"{method} {path}: {(int)response.StatusCode}");
        }
        Assert.True(admitted.Count == 0, "the challenge was not refused as a bearer:\n" + string.Join("\n", admitted));
    }

    [Fact]
    public async Task TheChallenge_IsRefusedAsARefreshCookie_AndAsAStepUpGrant()
    {
        var (email, factor) = await SeedEnrolledAsync();
        var pending = await Factory.PasswordStepAsync(email);

        var refresh = await Factory.CreateClient(TestHarness.Cookieless(Factory))
            .PostRefreshAsync(pending.Challenge, expectedAccount: factor.AccountId.ToString());
        Assert.Equal(HttpStatusCode.Unauthorized, refresh.StatusCode);

        using var scope = Factory.Services.CreateScope();
        var grant = await scope.ServiceProvider.GetRequiredService<IStepUpGrantService>()
            .ValidateAsync(factor.AccountId, factor.UserId, pending.Challenge);
        Assert.Equal(StepUpErrorCodes.Required, grant.Error.Code);
    }

    // The bearer handler refuses the audience: a token with the challenge's
    // audience and a valid credential_epoch still gets 401.
    [Fact]
    public async Task ATokenWithTheChallengeAudience_IsRefusedByTheBearerHandler()
    {
        var (email, _) = await SeedEnrolledAsync();
        var claims = ClaimsOf((await Factory.PasswordStepAsync(email)).Challenge);
        claims.Add(new Claim("credential_epoch", claims.Single(c => c.Type == SecondFactorChallenge.EpochClaim).Value));

        var response = await GetMeAsync(Sign(claims, SecondFactorChallenge.Audience));

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    // CredentialEpochMiddleware refuses the claim set: the challenge's own
    // claims re-signed for the API audience carry no credential_epoch.
    [Fact]
    public async Task TheChallengeClaims_UnderTheApiAudience_AreRefusedByTheEpochCheck()
    {
        var (email, _) = await SeedEnrolledAsync();
        var claims = ClaimsOf((await Factory.PasswordStepAsync(email)).Challenge);

        var response = await GetMeAsync(Sign(claims, Factory.Services.GetRequiredService<IOptions<JwtOptions>>().Value.Audience));

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal("Auth.CredentialsSuperseded", (await ProblemOf(response)).Title);
    }

    // G3.7
    [Fact]
    public async Task AnUnenrolledLogin_IsUnchanged_AndAnEnrolledSessionCarriesTheTwoFactorClaim()
    {
        var email = $"plain-{Guid.NewGuid():N}@test.local";
        await Factory.SeedAccountWithUserAsync(email);
        var plain = await Factory.TryLoginAsync(email, TestHarness.Password);
        var body = JsonDocument.Parse(await plain.Content.ReadAsStringAsync()).RootElement;
        Assert.Equal(["accessToken", "accessTokenExpiry"], body.EnumerateObject().Select(p => p.Name).Order());
        var plainClaims = new JwtSecurityTokenHandler().ReadJwtToken(body.GetProperty("accessToken").GetString()).Claims
            .Select(c => c.Type).Distinct().Order();
        Assert.Equal(["account_id", "aud", "credential_epoch", "email", "exp", "iss", "nbf", "role", "sub"], plainClaims);

        var (enrolledEmail, _) = await SeedEnrolledAsync();
        var session = await Factory.LoginAsync(enrolledEmail);
        Assert.Equal("true", new JwtSecurityTokenHandler().ReadJwtToken(session.AccessToken).Claims
            .Single(c => c.Type == "two_factor").Value);

        var app = await ConnectedAppToken.IssueAsync(Factory, session.AccessToken, await Factory.NextTotpCodeAsync(enrolledEmail));
        using var probe = await ConnectedAppToken.Client(Factory, app).GetAsync(SecondFactorFactory.OAuthProbePath);
        Assert.Equal("true", await probe.Content.ReadAsStringAsync());
    }

    // #1443 (record 1282 decision 17): access tokens carry passkey: "true" when
    // the user has a passkey, omit it otherwise, leave two_factor unchanged, and
    // copy it into connected-app tokens via SessionClaimTypes.
    [Fact]
    public async Task APasskeySession_CarriesThePasskeyClaim_AndPropagatesItToConnectedApps()
    {
        var (appOnlyEmail, _) = await SeedEnrolledAsync();
        var appOnlySession = await Factory.LoginAsync(appOnlyEmail);
        var appOnlyClaims = new JwtSecurityTokenHandler().ReadJwtToken(appOnlySession.AccessToken).Claims.ToList();
        Assert.Contains(appOnlyClaims, c => c.Type == "two_factor" && c.Value == "true");
        Assert.DoesNotContain(appOnlyClaims, c => c.Type == "passkey");
        var appOnlyConnected = await ConnectedAppToken.IssueAsync(
            Factory, appOnlySession.AccessToken, await Factory.NextTotpCodeAsync(appOnlyEmail));
        using var appOnlyPasskeyProbe = await ConnectedAppToken.Client(Factory, appOnlyConnected)
            .GetAsync(SecondFactorFactory.OAuthProbePath + "?claim=passkey");
        Assert.Equal("absent", await appOnlyPasskeyProbe.Content.ReadAsStringAsync());

        var user = await PasskeyUserAsync();
        var signedIn = await SignInWithPasskeyAsync(user.Key);
        Assert.Equal(HttpStatusCode.OK, signedIn.StatusCode);
        var session = await TestHarness.ReadTokensAsync(signedIn);
        var passkeyClaims = new JwtSecurityTokenHandler().ReadJwtToken(session.AccessToken).Claims.ToList();
        Assert.Equal("true", Assert.Single(passkeyClaims, c => c.Type == "passkey").Value);
        Assert.DoesNotContain(passkeyClaims, c => c.Type == "two_factor");

        var refreshed = await RefreshAsync(user.AccountId, session.RefreshToken);
        Assert.Equal(HttpStatusCode.OK, refreshed.StatusCode);
        var refreshedClaims = new JwtSecurityTokenHandler().ReadJwtToken((await TestHarness.ReadTokensAsync(refreshed)).AccessToken).Claims.ToList();
        Assert.Equal("true", Assert.Single(refreshedClaims, c => c.Type == "passkey").Value);
        Assert.DoesNotContain(refreshedClaims, c => c.Type == "two_factor");

        var client = Factory.CreateAuthedClient(session.AccessToken);
        var grant = (await GrantOf(await StepUpWithKeyAsync(client, user.Key)))!;
        var connected = await ConnectedAppToken.IssueAsync(Factory, session.AccessToken, grant: grant);
        using var passkeyProbe = await ConnectedAppToken.Client(Factory, connected)
            .GetAsync(SecondFactorFactory.OAuthProbePath + "?claim=passkey");
        using var twoFactorProbe = await ConnectedAppToken.Client(Factory, connected)
            .GetAsync(SecondFactorFactory.OAuthProbePath);
        Assert.Equal("true", await passkeyProbe.Content.ReadAsStringAsync());
        Assert.Equal("absent", await twoFactorProbe.Content.ReadAsStringAsync());

        // Enrolling the app beside the passkey carries both claims.
        var appGrant = (await GrantOf(await StepUpWithKeyAsync(client, user.Key)))!;
        var start = await ReadStartAsync(await SendWithGrantAsync(client, HttpMethod.Post, StartPath, appGrant));
        var confirmed = await ConfirmAsync(client, CodeAt(start.Key));
        Assert.Equal(HttpStatusCode.OK, confirmed.StatusCode);
        var bothToken = (await confirmed.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>()).GetProperty("accessToken").GetString()!;
        var bothClaims = new JwtSecurityTokenHandler().ReadJwtToken(bothToken).Claims.ToList();
        Assert.Equal("true", Assert.Single(bothClaims, c => c.Type == "two_factor").Value);
        Assert.Equal("true", Assert.Single(bothClaims, c => c.Type == "passkey").Value);

        var bothClient = Factory.CreateAuthedClient(bothToken);
        var removedGrant = (await GrantOf(await StepUpWithKeyAsync(bothClient, user.Key)))!;
        var removed = await RemovePasskeyAsync(bothClient, user.Key.Id, removedGrant);
        Assert.Equal(HttpStatusCode.OK, removed.StatusCode);
        var afterRemovalClaims = new JwtSecurityTokenHandler().ReadJwtToken((await TestHarness.ReadTokensAsync(removed)).AccessToken).Claims.ToList();
        Assert.Equal("true", Assert.Single(afterRemovalClaims, c => c.Type == "two_factor").Value);
        Assert.DoesNotContain(afterRemovalClaims, c => c.Type == "passkey");
    }

    // G3.9
    [Fact]
    public async Task AChallengeOlderThanFiveMinutes_IsExpired_AndChargesNothing()
    {
        var (email, factor) = await SeedEnrolledAsync();
        var pending = await Factory.PasswordStepAsync(email);

        Factory.Clock.Advance(TimeSpan.FromMinutes(5) + TimeSpan.FromSeconds(1));
        var response = await PostCodeAsync(pending.Challenge, CodeAt(factor, 0));

        var answer = await ProblemOf(response);
        Assert.Equal((HttpStatusCode.Unauthorized, SecondFactorErrorCodes.ChallengeExpired), (answer.Status, answer.Title));
        var counters = await CountersAsync(factor);
        Assert.Equal((0, 0, 0L), (counters.AccessFailed, counters.DailyFailures, counters.SignIns));
    }

    // G3.12
    [Fact]
    public async Task AWrongCode_AReusedCode_AndALockedAccount_GetOneAnswer()
    {
        var (email, factor) = await SeedEnrolledAsync();
        var pending = await Factory.PasswordStepAsync(email);
        var wrong = await ProblemOf(await PostCodeAsync(pending.Challenge, WrongCode(factor)));

        // The enrolment confirm spent the current step, so its code is a reuse.
        var reused = await ProblemOf(await PostCodeAsync(pending.Challenge, CodeAt(factor, 0)));

        for (var i = 0; i < 4; i++) await PostCodeAsync(pending.Challenge, WrongCode(factor));
        Assert.NotNull((await CountersAsync(factor)).LockoutEnd);
        var locked = await ProblemOf(await PostCodeAsync(pending.Challenge, CodeAt(factor, 1)));

        Assert.Equal((HttpStatusCode.BadRequest, SecondFactorErrorCodes.Incorrect), (wrong.Status, wrong.Title));
        Assert.Equal(wrong, reused);
        Assert.Equal(wrong, locked);
    }

    // Brief carry "Parse before digest": a malformed code is refused uncharged,
    // never a 500, and a dead challenge answers first.
    [Fact]
    public async Task AMalformedCode_IsRefusedUncharged_AfterTheChallengeIsRead()
    {
        var (email, factor) = await SeedEnrolledAsync();
        var pending = await Factory.PasswordStepAsync(email);

        string[] malformed = ["12345", "1234567", "abc-def", "BCDF-GHJK-MNPQ-RTV", "BCDF-GHJK-MNPQ-RTVA", "", "١٢٣٤٥٦"];
        foreach (var code in malformed)
        {
            var answer = await ProblemOf(await PostCodeAsync(pending.Challenge, code));
            Assert.Equal((HttpStatusCode.BadRequest, SecondFactorErrorCodes.Incorrect), (answer.Status, answer.Title));
        }
        var dead = await ProblemOf(await PostCodeAsync(pending.Challenge + "x", "12345"));

        Assert.Equal((HttpStatusCode.Unauthorized, SecondFactorErrorCodes.ChallengeExpired), (dead.Status, dead.Title));
        Assert.Equal(0, (await CountersAsync(factor)).AccessFailed);
    }

    // G3.10, with the code step's own twin of AmbientPrincipalOnLoginTests (#532).
    [Fact]
    public async Task AnotherFarmsBearer_ChangesNothing_AboutWhoIsCharged_OrWhoSignsIn()
    {
        var (email, factor) = await SeedEnrolledAsync();
        var foreignEmail = $"foreign-{Guid.NewGuid():N}@test.local";
        await Factory.SeedAccountWithUserAsync(foreignEmail);
        var foreignBearer = await Factory.LoginForAccessTokenAsync(foreignEmail);
        var client = Factory.CreateClient(TestHarness.Cookieless(Factory));
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", foreignBearer);
        var pending = await Factory.PasswordStepAsync(email);

        var wrong = await client.PostAsJsonAsync(TestHarness.SecondFactorPath, new { challenge = pending.Challenge, code = WrongCode(factor) });
        Assert.Equal(HttpStatusCode.BadRequest, wrong.StatusCode);
        var charged = await CountersAsync(factor);
        Assert.Equal((1, 1), (charged.AccessFailed, charged.DailyFailures));

        await SupersedeAsync(foreignEmail);
        var right = await client.PostAsJsonAsync(TestHarness.SecondFactorPath, new { challenge = pending.Challenge, code = CodeAt(factor, 1) });
        Assert.Equal(HttpStatusCode.OK, right.StatusCode);
    }

    private static List<Claim> ClaimsOf(string jwt) =>
        [.. new JwtSecurityTokenHandler().ReadJwtToken(jwt).Claims
            .Where(c => c.Type is not ("aud" or "iss" or "exp" or "nbf" or "iat"))];

    private string Sign(IEnumerable<Claim> claims, string audience)
    {
        var options = Factory.Services.GetRequiredService<IOptions<JwtOptions>>().Value;
        using var rsa = RSA.Create();
        rsa.ImportFromPem(PemKey.Normalize(options.PrivateKeyPem));
        var credentials = new SigningCredentials(new RsaSecurityKey(rsa), SecurityAlgorithms.RsaSha256)
        {
            CryptoProviderFactory = new CryptoProviderFactory { CacheSignatureProviders = false }
        };
        var now = DateTime.UtcNow;
        return new JwtSecurityTokenHandler().WriteToken(
            new JwtSecurityToken(options.Issuer, audience, claims, now, now.AddMinutes(5), credentials));
    }

    // Every method of every route that demands an authenticated caller, /mcp
    // included, with a placeholder for each route parameter.
    private List<(string Method, string Path)> AuthorizedRoutes() =>
        [.. Factory.Services.GetRequiredService<EndpointDataSource>().Endpoints.OfType<RouteEndpoint>()
            .Where(e => e.Metadata.GetMetadata<IAuthorizeData>() is not null && e.Metadata.GetMetadata<IAllowAnonymous>() is null)
            .SelectMany(e => (e.Metadata.GetMetadata<HttpMethodMetadata>()?.HttpMethods is { Count: > 0 } methods ? methods : ["GET"]).Select(method => (
                Method: method,
                Path: "/" + string.Join('/', e.RoutePattern.RawText!.Trim('/').Split('/').Select(segment =>
                    segment.StartsWith('{') ? Guid.NewGuid().ToString() : segment)))))];
}
