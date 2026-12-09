using System.Net;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Api.IntegrationTests.Mcp;
using Cluckwork.Api.Modules.Access.Auth;
using Cluckwork.Application.Common;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Cluckwork.Api.IntegrationTests;

// #1530 — idempotency_records keeps a SHA-256 of each tracked write's body for 48 h.
// Creating a user and setting a user's password carry the new password in the body,
// so the stored hash must not depend on it: otherwise anyone who can read the table
// can test password guesses against a fast, unsalted hash instead of PBKDF2.
[Collection(IntegrationCollection.Name)]
public sealed class IdempotencyPasswordHashTests(CluckworkWebApplicationFactory factory)
{
    private sealed record StepUpDto(string Token, DateTimeOffset ExpiresAt);
    private sealed record UserRow(Guid Id, string Email);
    private sealed record CreatedUserDto(Guid Id);

    private static string FreshPassword() => $"Aa1!{Guid.NewGuid():N}";

    private static async Task<string> StepUpTokenAsync(HttpClient client)
    {
        var proof = await client.PostAsJsonAsync("/api/v1/auth/step-up", new { password = TestHarness.Password });
        proof.EnsureSuccessStatusCode();
        return (await proof.Content.ReadFromJsonAsync<StepUpDto>())!.Token;
    }

    private static async Task<HttpResponseMessage> SendWithStepUpAsync(
        HttpClient client, HttpMethod method, string path, string json,
        Encoding? encoding = null, string? idempotencyKey = null)
    {
        var request = new HttpRequestMessage(method, path)
        {
            Content = new StringContent(json, encoding ?? Encoding.UTF8, "application/json")
        };
        request.Headers.Add("Idempotency-Key", idempotencyKey ?? Guid.NewGuid().ToString());
        request.Headers.Add(AuthEndpoints.StepUpHeaderName, await StepUpTokenAsync(client));
        return await client.SendAsync(request);
    }

    private Task<List<string>> StoredHashesAsync(Guid accountId) =>
        factory.WithTenantScopeAsync(accountId, db => db.IdempotencyRecords.AsNoTracking()
            .Where(r => r.AccountId == accountId).Select(r => r.RequestHash).ToListAsync());

    private static string Sha256Hex(string json) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(json))).ToLowerInvariant();

    private async Task<(Guid AccountId, HttpClient Admin, Guid WorkerId, string WorkerEmail)> SeedAdminAndWorkerAsync()
    {
        var adminEmail = $"admin-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(adminEmail);
        var admin = factory.CreateAuthedClient(await factory.LoginForAccessTokenAsync(adminEmail));
        var workerEmail = $"hand-{Guid.NewGuid():N}@test.local";
        await factory.SeedUserAsync(accountId, workerEmail, asAdmin: false);
        var users = await admin.GetFromJsonAsync<List<UserRow>>("/api/v1/users");
        return (accountId, admin, users!.Single(u => u.Email == workerEmail).Id, workerEmail);
    }

    [Fact]
    public async Task SetUserPassword_StoredHash_DoesNotDependOnThePassword()
    {
        var (accountId, admin, workerId, _) = await SeedAdminAndWorkerAsync();

        var bodies = new[] { FreshPassword(), FreshPassword() }
            .Select(p => JsonSerializer.Serialize(new { newPassword = p })).ToArray();
        foreach (var body in bodies)
            Assert.Equal(HttpStatusCode.NoContent,
                (await SendWithStepUpAsync(admin, HttpMethod.Put, $"/api/v1/users/{workerId}/password", body)).StatusCode);

        var hashes = await StoredHashesAsync(accountId);
        Assert.Equal(2, hashes.Count);
        Assert.Single(hashes.Distinct());
        Assert.DoesNotContain(hashes, h => bodies.Select(Sha256Hex).Contains(h));
    }

    [Fact]
    public async Task CreateUser_StoredHash_IsNotAHashOfTheBodyWithThePassword()
    {
        var adminEmail = $"admin-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(adminEmail);
        var admin = factory.CreateAuthedClient(await factory.LoginForAccessTokenAsync(adminEmail));
        var email = $"new-{Guid.NewGuid():N}@test.local";
        var body = JsonSerializer.Serialize(new
        {
            email, password = FreshPassword(), role = "Worker"
        });
        var bodyWithoutPassword = JsonSerializer.Serialize(new
        {
            email, role = "Worker"
        });

        Assert.Equal(HttpStatusCode.Created,
            (await SendWithStepUpAsync(admin, HttpMethod.Post, "/api/v1/users", body)).StatusCode);

        var hash = Assert.Single(await StoredHashesAsync(accountId));
        Assert.NotEqual(Sha256Hex(body), hash);
        Assert.Equal(Sha256Hex(bodyWithoutPassword), hash);
    }

    [Fact]
    public async Task SetUserPassword_DuplicateJsonKeys_SucceedsAndDropsPasswords()
    {
        var (accountId, admin, workerId, _) = await SeedAdminAndWorkerAsync();

        var first = $"{{\"newPassword\":\"{FreshPassword()}\",\"newPassword\":\"{FreshPassword()}\"}}";
        var second = $"{{\"newPassword\":\"{FreshPassword()}\",\"newPassword\":\"{FreshPassword()}\"}}";

        Assert.Equal(HttpStatusCode.NoContent,
            (await SendWithStepUpAsync(admin, HttpMethod.Put, $"/api/v1/users/{workerId}/password", first)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent,
            (await SendWithStepUpAsync(admin, HttpMethod.Put, $"/api/v1/users/{workerId}/password", second)).StatusCode);

        var hashes = await StoredHashesAsync(accountId);
        Assert.Equal(2, hashes.Count);
        Assert.All(hashes, h => Assert.Equal(Sha256Hex("{}"), h));
    }

    [Fact]
    public async Task SetUserPassword_Utf16Charset_RejectedWith400AndNoRecord()
    {
        var (accountId, admin, workerId, _) = await SeedAdminAndWorkerAsync();
        var body = JsonSerializer.Serialize(new { newPassword = FreshPassword() });

        var response = await SendWithStepUpAsync(
            admin, HttpMethod.Put, $"/api/v1/users/{workerId}/password", body, Encoding.Unicode);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Empty(await StoredHashesAsync(accountId));
    }

    [Fact]
    public async Task SetUserPassword_UnpairedSurrogateKey_RejectedWith400AndNoRecord()
    {
        var (accountId, admin, workerId, _) = await SeedAdminAndWorkerAsync();
        var body = $"{{\"\\uD800\":\"x\",\"newPassword\":\"{FreshPassword()}\"}}";

        var response = await SendWithStepUpAsync(
            admin, HttpMethod.Put, $"/api/v1/users/{workerId}/password", body);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Empty(await StoredHashesAsync(accountId));
    }

    [Fact]
    public async Task OrdinaryWrite_NoncanonicalWhitespace_PreservesExactLegacyRequestHash()
    {
        var (accountId, admin, workerId, _) = await SeedAdminAndWorkerAsync();
        const string query = "?note=keep";
        const string body = "{\n  \"name\" :  \"Renamed Hand\"\n}";
        var request = new HttpRequestMessage(HttpMethod.Put, $"/api/v1/users/{workerId}{query}")
        {
            Content = new StringContent(body, Encoding.UTF8, "application/json")
        };
        request.Headers.Add("Idempotency-Key", Guid.NewGuid().ToString());

        var response = await admin.SendAsync(request);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var hash = Assert.Single(await StoredHashesAsync(accountId));
        Assert.Equal(Sha256Hex($"{query}\n{body}"), hash);
    }

    [Fact]
    public async Task CreateUser_WithoutContentType_SkipsIdempotencyAndNeverInsertsClaim()
    {
        var adminEmail = $"admin-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(adminEmail);
        var token = await factory.LoginForAccessTokenAsync(adminEmail);
        var claims = new ClaimCounter();
        using var host = factory.WithWebHostBuilder(b => b.ConfigureTestServices(services =>
            services.ConfigureDbContext<AppDbContext>(options => options.AddInterceptors(claims))));
        using var admin = host.CreateClient();
        admin.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);

        var stepUp = await StepUpTokenAsync(admin);
        claims.Reset();

        var body = JsonSerializer.Serialize(new
        {
            email = $"new-{Guid.NewGuid():N}@test.local", password = FreshPassword(), role = "Worker"
        });
        var request = new HttpRequestMessage(HttpMethod.Post, "/api/v1/users")
        {
            Content = new ByteArrayContent(Encoding.UTF8.GetBytes(body))
        };
        request.Headers.Add("Idempotency-Key", Guid.NewGuid().ToString());
        request.Headers.Add(AuthEndpoints.StepUpHeaderName, stepUp);

        var response = await admin.SendAsync(request);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal(0, claims.Count);
        Assert.Empty(await StoredHashesAsync(accountId));
    }

    [Fact]
    public async Task SetUserPassword_QuotedUtf8Charset_RejectedWith400AndNoRecord()
    {
        var (accountId, admin, workerId, _) = await SeedAdminAndWorkerAsync();
        var body = JsonSerializer.Serialize(new { newPassword = FreshPassword() });
        var content = new ByteArrayContent(Encoding.UTF8.GetBytes(body));
        content.Headers.TryAddWithoutValidation("Content-Type", "application/json; charset=\"UTF-8\"");
        var request = new HttpRequestMessage(HttpMethod.Put, $"/api/v1/users/{workerId}/password")
        {
            Content = content
        };
        request.Headers.Add("Idempotency-Key", Guid.NewGuid().ToString());
        request.Headers.Add(AuthEndpoints.StepUpHeaderName, await StepUpTokenAsync(admin));

        var response = await admin.SendAsync(request);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Empty(await StoredHashesAsync(accountId));
    }

    private static ByteArrayContent InvalidUtf8PasswordContent()
    {
        var password = Encoding.UTF8.GetBytes(FreshPassword());
        byte[] bytes = [.. "{\"newPassword\":\""u8, .. password[..4], 0xFF, .. password[4..], .. "\"}"u8];
        var content = new ByteArrayContent(bytes);
        content.Headers.ContentType = new MediaTypeHeaderValue("application/json");
        return content;
    }

    [Fact]
    public async Task SetUserPassword_InvalidUtf8InPassword_FreshKey_RejectedWith400AndZeroClaims()
    {
        var adminEmail = $"admin-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(adminEmail);
        var token = await factory.LoginForAccessTokenAsync(adminEmail);
        var workerEmail = $"hand-{Guid.NewGuid():N}@test.local";
        await factory.SeedUserAsync(accountId, workerEmail, asAdmin: false);
        var claims = new ClaimCounter();
        using var host = factory.WithWebHostBuilder(b => b.ConfigureTestServices(services =>
            services.ConfigureDbContext<AppDbContext>(options => options.AddInterceptors(claims))));
        using var admin = host.CreateClient();
        admin.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var workerId = (await admin.GetFromJsonAsync<List<UserRow>>("/api/v1/users"))!
            .Single(u => u.Email == workerEmail).Id;

        var stepUp = await StepUpTokenAsync(admin);
        claims.Reset();

        var request = new HttpRequestMessage(HttpMethod.Put, $"/api/v1/users/{workerId}/password")
        {
            Content = InvalidUtf8PasswordContent()
        };
        request.Headers.Add("Idempotency-Key", Guid.NewGuid().ToString());
        request.Headers.Add(AuthEndpoints.StepUpHeaderName, stepUp);

        var response = await admin.SendAsync(request);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(0, claims.Count);
        Assert.Empty(await StoredHashesAsync(accountId));
    }

    [Fact]
    public async Task SetUserPassword_InvalidUtf8InPassword_CompletedKey_RejectedWith400AndZeroNewClaims()
    {
        var adminEmail = $"admin-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(adminEmail);
        var token = await factory.LoginForAccessTokenAsync(adminEmail);
        var workerEmail = $"hand-{Guid.NewGuid():N}@test.local";
        await factory.SeedUserAsync(accountId, workerEmail, asAdmin: false);
        var claims = new ClaimCounter();
        using var host = factory.WithWebHostBuilder(b => b.ConfigureTestServices(services =>
            services.ConfigureDbContext<AppDbContext>(options => options.AddInterceptors(claims))));
        using var admin = host.CreateClient();
        admin.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var workerId = (await admin.GetFromJsonAsync<List<UserRow>>("/api/v1/users"))!
            .Single(u => u.Email == workerEmail).Id;

        var key = Guid.NewGuid().ToString();
        var validBody = JsonSerializer.Serialize(new { newPassword = FreshPassword() });
        Assert.Equal(HttpStatusCode.NoContent,
            (await SendWithStepUpAsync(admin, HttpMethod.Put, $"/api/v1/users/{workerId}/password", validBody, idempotencyKey: key)).StatusCode);

        var stepUp = await StepUpTokenAsync(admin);
        claims.Reset();

        var request = new HttpRequestMessage(HttpMethod.Put, $"/api/v1/users/{workerId}/password")
        {
            Content = InvalidUtf8PasswordContent()
        };
        request.Headers.Add("Idempotency-Key", key);
        request.Headers.Add(AuthEndpoints.StepUpHeaderName, stepUp);

        var response = await admin.SendAsync(request);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(0, claims.Count);
    }

    [Fact]
    public async Task SetUserPassword_SameKeyWithDifferentPassword_ReplaysFirstResultAndKeepsFirstPassword()
    {
        var (accountId, admin, workerId, workerEmail) = await SeedAdminAndWorkerAsync();
        var key = Guid.NewGuid().ToString();
        var firstPassword = FreshPassword();
        var secondPassword = FreshPassword();

        var firstResponse = await SendWithStepUpAsync(
            admin, HttpMethod.Put, $"/api/v1/users/{workerId}/password",
            JsonSerializer.Serialize(new { newPassword = firstPassword }), idempotencyKey: key);
        var secondResponse = await SendWithStepUpAsync(
            admin, HttpMethod.Put, $"/api/v1/users/{workerId}/password",
            JsonSerializer.Serialize(new { newPassword = secondPassword }), idempotencyKey: key);

        Assert.Equal(HttpStatusCode.NoContent, firstResponse.StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, secondResponse.StatusCode);

        var resetAudits = await factory.WithTenantScopeAsync(accountId, db => db.AuditEvents.AsNoTracking()
            .Where(a => a.AccountId == accountId && a.Action == AuditActions.UserPasswordSet)
            .ToListAsync());
        Assert.Single(resetAudits);

        var farmCode = await factory.FarmCodeForAsync(workerEmail);
        var anon = factory.CreateClient(TestHarness.Cookieless(factory));
        var firstLogin = await anon.PostAsJsonAsync(
            "/api/v1/auth/login", new { farmCode, email = workerEmail, password = firstPassword });
        var secondLogin = await anon.PostAsJsonAsync(
            "/api/v1/auth/login", new { farmCode, email = workerEmail, password = secondPassword });
        Assert.Equal(HttpStatusCode.OK, firstLogin.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, secondLogin.StatusCode);
    }

    [Fact]
    public async Task CreateUser_SameKeyWithDifferentPassword_ReplaysOriginalUserId()
    {
        var adminEmail = $"admin-{Guid.NewGuid():N}@test.local";
        await factory.SeedAccountWithUserAsync(adminEmail);
        var admin = factory.CreateAuthedClient(await factory.LoginForAccessTokenAsync(adminEmail));
        var email = $"new-{Guid.NewGuid():N}@test.local";
        var key = Guid.NewGuid().ToString();

        var first = await SendWithStepUpAsync(
            admin, HttpMethod.Post, "/api/v1/users",
            JsonSerializer.Serialize(new { email, password = FreshPassword(), role = "Worker" }),
            idempotencyKey: key);
        var second = await SendWithStepUpAsync(
            admin, HttpMethod.Post, "/api/v1/users",
            JsonSerializer.Serialize(new { email, password = FreshPassword(), role = "Worker" }),
            idempotencyKey: key);

        Assert.Equal(HttpStatusCode.Created, first.StatusCode);
        Assert.Equal(HttpStatusCode.Created, second.StatusCode);
        var firstId = (await first.Content.ReadFromJsonAsync<CreatedUserDto>())!.Id;
        var secondId = (await second.Content.ReadFromJsonAsync<CreatedUserDto>())!.Id;
        Assert.Equal(firstId, secondId);
    }

    [Fact]
    public async Task SetUserPassword_WithQueryString_IncludesQueryInRedactedHash()
    {
        var (accountId, admin, workerId, _) = await SeedAdminAndWorkerAsync();
        const string query = "?note=keep";
        var body = JsonSerializer.Serialize(new { newPassword = FreshPassword() });

        var response = await SendWithStepUpAsync(
            admin, HttpMethod.Put, $"/api/v1/users/{workerId}/password{query}", body);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var hash = Assert.Single(await StoredHashesAsync(accountId));
        Assert.Equal(Sha256Hex($"{query}\n{{}}"), hash);
    }
}
