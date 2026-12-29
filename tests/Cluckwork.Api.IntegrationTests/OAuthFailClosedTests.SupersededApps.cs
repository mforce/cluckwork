using System.Net;
using System.Text.Json;
using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Domain.Modules.Farm.Contracts;
using Cluckwork.Infrastructure.Modules.Access.OAuth;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using OpenIddict.Abstractions;
using Cluckwork.Infrastructure.Modules.Access.Identity;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace Cluckwork.Api.IntegrationTests;

// #1229 — a credential-epoch bump disconnects the user's apps rather than leaving them
// listed and refused, and a refused request is never recorded as use.
public sealed partial class OAuthFailClosedTests
{
    [Fact]
    public async Task PasswordChange_DisconnectsTheApp()
    {
        var user = await SeedAsync(Roles.Manager);
        var app = await ConnectAsync(factory, user, ReadScope);

        var jwt = await ChangePasswordAsync(factory, user.Jwt);
        var (authorizations, tokens) = await StillValidAsync(user);
        var listed = await Client(factory, jwt).GetFromJsonAsync<JsonElement>("/api/v1/me/connected-apps");
        using var retry = await Client(factory, app.Token).GetAsync(Probe.Read);

        Assert.True(authorizations == 0, $"{authorizations} authorization(s) stayed valid after a password change");
        Assert.True(tokens == 0, $"{tokens} token(s) stayed valid after a password change");
        Assert.Equal(0, listed.GetArrayLength());
        Assert.Equal(HttpStatusCode.Unauthorized, retry.StatusCode);
    }

    // A connection the bump did not reach: one approved while the bump committed, or one
    // left from before #1229. Bumping the column directly leaves exactly that behind.
    [Fact]
    public async Task SupersededToken_IsRevoked_OnItsNextRequest()
    {
        var user = await SeedAsync(Roles.Manager);
        var app = await ConnectAsync(factory, user, ReadScope);
        await BumpEpochBehindTheSweepAsync(user);

        using var retry = await Client(factory, app.Token).GetAsync(Probe.Read);
        var (authorizations, tokens) = await StillValidAsync(user);

        Assert.Equal(HttpStatusCode.Unauthorized, retry.StatusCode);
        Assert.Equal("Auth.CredentialsSuperseded", await TitleOf(retry));
        Assert.True(tokens == 0, $"{tokens} superseded token(s) stayed valid");
        Assert.True(authorizations == 1, "the superseded token's refusal revoked its whole approval");
    }

    // Suspension bumps the epoch without touching OAuth rows, so reconnecting afterwards
    // reuses the old approval. The old token's refusal must not take the new token with it.
    [Fact]
    public async Task SupersededToken_LeavesAReconnectionUnderTheSameApprovalWorking()
    {
        var user = await SeedAsync(Roles.Manager);
        var old = await ConnectAsync(factory, user, ReadScope);
        await SuspendAndReactivateAsync(user.AccountId);
        var email = await factory.WithTenantScopeAsync(user.AccountId, db =>
            db.Users.Where(u => u.Id == user.Id).Select(u => u.Email!).SingleAsync());
        var jwt = await factory.LoginForAccessTokenAsync(email);
        var fresh = await ConnectAsync(factory, user with { Jwt = jwt }, [ReadScope], old.ClientId);
        var approvals = await factory.WithTenantScopeAsync(user.AccountId, db =>
            db.OAuthAuthorizations.CountAsync(a => a.Subject == user.Id.ToString()));

        using var oldRetry = await Client(factory, old.Token).GetAsync(Probe.Read);
        using var freshAfter = await Client(factory, fresh.Token).GetAsync(Probe.Read);

        Assert.True(approvals == 1, $"the reconnection did not reuse the approval ({approvals} found), so nothing is shared");
        Assert.Equal(HttpStatusCode.Unauthorized, oldRetry.StatusCode);
        Assert.Equal("Auth.CredentialsSuperseded", await TitleOf(oldRetry));
        Assert.True(freshAfter.StatusCode == HttpStatusCode.OK, "the old token's refusal disconnected the reconnection");
    }

    // OpenIddict writes a token row twice when it issues one: insert, then the payload
    // update, each a full-row write guarded by ConcurrencyToken. A writer holding the row
    // from before the revocation stands in for the second write; it must fail rather than
    // put `valid` back.
    [Fact]
    public async Task PasswordChange_FailsAnInFlightTokenWrite()
    {
        var user = await SeedAsync(Roles.Manager);
        await ConnectAsync(factory, user, ReadScope);
        await using var writer = factory.Services.CreateAsyncScope();
        var (tokens, row) = await LoadValidTokenAsync(writer, user);

        await ChangePasswordAsync(factory, user.Jwt);

        await Assert.ThrowsAsync<OpenIddictExceptions.ConcurrencyException>(async () => await tokens.UpdateAsync(row));
        var (_, stillValid) = await StillValidAsync(user);
        Assert.True(stillValid == 0, "an in-flight write put a revoked token back to valid");
    }

    [Fact]
    public async Task SupersededRefusal_FailsAnInFlightTokenWrite()
    {
        var user = await SeedAsync(Roles.Manager);
        var app = await ConnectAsync(factory, user, ReadScope);
        await using var writer = factory.Services.CreateAsyncScope();
        var (tokens, row) = await LoadValidTokenAsync(writer, user);
        await BumpEpochBehindTheSweepAsync(user);

        (await Client(factory, app.Token).GetAsync(Probe.Read)).Dispose();

        await Assert.ThrowsAsync<OpenIddictExceptions.ConcurrencyException>(async () => await tokens.UpdateAsync(row));
        var (_, stillValid) = await StillValidAsync(user);
        Assert.True(stillValid == 0, "an in-flight write put a revoked token back to valid");
    }

    [Fact]
    public async Task RefusedRequest_DoesNotMoveLastUsed()
    {
        var user = await SeedAsync(Roles.Manager);
        var app = await ConnectAsync(factory, user, ReadScope);
        (await Client(factory, app.Token).GetAsync(Probe.Read)).Dispose();
        // Past the interval, so any stamp would move it.
        await factory.WithTenantScopeAsync(user.AccountId, db => db.OAuthAuthorizations
            .Where(a => a.Subject == user.Id.ToString())
            .ExecuteUpdateAsync(setters => setters.SetProperty(
                a => EF.Property<DateTimeOffset?>(a, OAuthAuthorizationConfiguration.LastUsedAtUtc),
                a => DateTimeOffset.UtcNow - ConnectedApps.LastUsedInterval - TimeSpan.FromMinutes(1))));
        await BumpEpochBehindTheSweepAsync(user);
        var before = await StoredLastUsedAsync(user);

        using var retry = await Client(factory, app.Token).GetAsync(Probe.Read);
        var after = await StoredLastUsedAsync(user);

        Assert.Equal(HttpStatusCode.Unauthorized, retry.StatusCode);
        Assert.True(after == before, $"a refused request moved last used from {before:O} to {after:O}");
    }

    // Requests with the token race the bump. Whatever order they land in, the bump's
    // revocation stands, and the token is refused afterwards.
    [Fact]
    public async Task PasswordChange_RacingTokenUse_LeavesNothingValid()
    {
        var user = await SeedAsync(Roles.Manager);
        var app = await ConnectAsync(factory, user, ReadScope);
        var client = Client(factory, app.Token);

        var uses = Enumerable.Range(0, 20).Select(async _ => (await client.GetAsync(Probe.Read)).Dispose()).ToList();
        await ChangePasswordAsync(factory, user.Jwt);
        await Task.WhenAll(uses);
        var (authorizations, tokens) = await StillValidAsync(user);
        using var retry = await client.GetAsync(Probe.Read);

        Assert.True(authorizations == 0, $"{authorizations} authorization(s) survived the race");
        Assert.True(tokens == 0, $"{tokens} token(s) survived the race");
        Assert.Equal(HttpStatusCode.Unauthorized, retry.StatusCode);
    }

    [Fact]
    public async Task PasswordChange_ThenReconnect_Works()
    {
        var user = await SeedAsync(Roles.Manager);
        var first = await ConnectAsync(factory, user, ReadScope);

        // ApproveAsync steps up with TestHarness.Password, so the second change restores it.
        var changed = await ChangePasswordAsync(factory, user.Jwt);
        var jwt = await ChangePasswordAsync(factory, changed, TestHarness.Password + "x", TestHarness.Password);
        var again = await ConnectAsync(factory, user with { Jwt = jwt }, [ReadScope], first.ClientId);
        using var response = await Client(factory, again.Token).GetAsync(Probe.Read);
        var listed = await Client(factory, jwt).GetFromJsonAsync<JsonElement>("/api/v1/me/connected-apps");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal([first.ClientId], listed.EnumerateArray().Select(row => row.GetProperty("clientId").GetString()));
    }

    private static async Task<string> ChangePasswordAsync(WebApplicationFactory<Program> host, string jwt,
        string currentPassword = TestHarness.Password, string newPassword = TestHarness.Password + "x")
    {
        using var response = await Client(host, jwt).PostAsJsonAsync("/api/v1/auth/change-password",
            new { currentPassword, newPassword });
        response.EnsureSuccessStatusCode();
        return (await TestHarness.ReadTokensAsync(response)).AccessToken;
    }

    // From the row: Connected apps no longer lists a revoked connection.
    private Task<DateTimeOffset?> StoredLastUsedAsync(SeededUser user) =>
        factory.WithTenantScopeAsync(user.AccountId, db => db.OAuthAuthorizations
            .Where(a => a.Subject == user.Id.ToString())
            .Select(a => EF.Property<DateTimeOffset?>(a, OAuthAuthorizationConfiguration.LastUsedAtUtc))
            .SingleAsync());

    private static async Task<(IOpenIddictTokenManager Tokens, object Row)> LoadValidTokenAsync(
        AsyncServiceScope scope, SeededUser user)
    {
        var tokens = scope.ServiceProvider.GetRequiredService<IOpenIddictTokenManager>();
        await foreach (var row in tokens.FindBySubjectAsync(user.Id.ToString()))
            if (await tokens.HasStatusAsync(row, Statuses.Valid))
                return (tokens, row);
        throw new InvalidOperationException("the connection has no valid token");
    }

    private async Task SuspendAndReactivateAsync(Guid accountId)
    {
        foreach (var suspend in new[] { true, false })
        {
            using var scope = factory.Services.CreateScope();
            var service = scope.ServiceProvider.GetRequiredService<AccountSuspensionService>();
            var result = suspend
                ? await service.SuspendAsync(accountId, reason: null)
                : await service.ReactivateAsync(accountId, reason: null);
            Assert.True(result.IsSuccess, result.IsFailure ? result.Error.Description : "");
        }
    }

    private Task BumpEpochBehindTheSweepAsync(SeededUser user) =>
        factory.WithTenantScopeAsync(user.AccountId, db => db.Users.Where(u => u.Id == user.Id)
            .ExecuteUpdateAsync(setters => setters.SetProperty(u => u.CredentialEpoch, u => u.CredentialEpoch + 1)));
}
