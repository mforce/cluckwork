using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Api.Modules.Access.Auth;
using Cluckwork.Application.Common;
using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Access.Users;
using Cluckwork.Domain.Common;
using Cluckwork.Domain.Modules.Farm.Contracts;
using Cluckwork.Infrastructure.Modules.Access.Identity;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using Serilog.Events;
using System.IdentityModel.Tokens.Jwt;
using System.Net.Http.Headers;
using System.Net;
using System.Security.Cryptography;
using System.Text.Json;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace Cluckwork.Api.IntegrationTests;

public abstract class SecondFactorTestScope(SecondFactorFactory factory) : IDisposable
{
    private protected SecondFactorFactory Factory { get; } = factory;

    private protected const string ChangePasswordPath = "/api/v1/auth/change-password";

    private protected sealed record PasswordSession(
        string Email, Guid AccountId, Guid UserId, EnrolledFactor? Factor, TokenPairDto Tokens, HttpClient Client);

    // What a change writes, read before any follow-up request rotates a row.
    private protected sealed record PasswordState(
        int Epoch, string? PasswordHash, int RefreshRows, int Revoked, int AccessFailed, int DailyFailures);

    private protected async Task<PasswordSession> PasswordSessionAsync(bool enrolled)
    {
        var email = $"cp-{Guid.NewGuid():N}@test.local";
        var accountId = await Factory.SeedAccountWithUserAsync(email);
        var factor = enrolled ? await Factory.EnrolTwoFactorAsync(email) : null;
        var tokens = await Factory.LoginAsync(email);
        var userId = Guid.Parse(new JwtSecurityTokenHandler().ReadJwtToken(tokens.AccessToken).Subject);
        return new(email, accountId, userId, factor, tokens, Factory.CreateAuthedClient(tokens.AccessToken));
    }

    // "unenrolled" sends no code; "totp" and "recovery" are an enrolled user's two factors.
    private protected async Task<(PasswordSession Session, string? Code)> PasswordSessionAsync(string kind)
    {
        var session = await PasswordSessionAsync(enrolled: kind != "unenrolled");
        return (session, kind switch
        {
            "unenrolled" => null,
            "totp" => CodeAt(session.Factor!, 2),
            "recovery" => session.Factor!.RecoveryCodes[0],
            _ => throw new ArgumentOutOfRangeException(nameof(kind)),
        });
    }

    private protected Task<PasswordState> PasswordStateAsync(PasswordSession session) =>
        Factory.WithTenantScopeAsync(session.AccountId, async db =>
        {
            var user = await db.Users.AsNoTracking().Where(u => u.Id == session.UserId)
                .Select(u => new { u.CredentialEpoch, u.PasswordHash, u.AccessFailedCount, u.SecondFactorFailures })
                .SingleAsync();
            var rows = db.RefreshTokens.Where(t => t.UserId == session.UserId);
            return new PasswordState(user.CredentialEpoch, user.PasswordHash, await rows.CountAsync(),
                await rows.CountAsync(t => t.RevokedAt != null), user.AccessFailedCount, user.SecondFactorFailures);
        });

    private protected static Task<HttpResponseMessage> ChangePasswordAsync(
        HttpClient client, string currentPassword, string newPassword, string? code) =>
        client.PostWithKeyAsync(ChangePasswordPath, Guid.NewGuid().ToString(), code is null
            ? new { currentPassword, newPassword }
            : new { currentPassword, newPassword, code });

    // For an enrolled user a right password answers the code step's 401.
    private protected async Task<bool> PasswordSignsInAsync(string email, string password)
    {
        var response = await Factory.TryLoginAsync(email, password);
        return response.StatusCode == HttpStatusCode.OK
            || (await TestHarness.ReadProblemAsync(response)).GetProperty("title").GetString() == SecondFactorErrorCodes.Required;
    }

    private protected async Task<HttpStatusCode> RefreshStatusAsync(PasswordSession session, string refreshToken) =>
        (await Factory.CreateClient(TestHarness.Cookieless(Factory))
            .PostRefreshAsync(refreshToken, expectedAccount: session.AccountId.ToString())).StatusCode;

    private protected static string WeakPassword() =>
        Convert.ToHexString(RandomNumberGenerator.GetBytes(8)).ToLowerInvariant();
    private protected const string TwoFactorPath = "/api/v1/auth/two-factor";
    private protected const string StartPath = TwoFactorPath + "/start";
    private protected const string ConfirmPath = TwoFactorPath + "/confirm";

    private protected sealed record StartedEnrolment(string Key, string OtpauthUri);

    private protected static Task<HttpResponseMessage> SendWithGrantAsync(HttpClient client, HttpMethod method, string path, string? grant)
    {
        var request = new HttpRequestMessage(method, path);
        if (grant is not null) request.Headers.Add(AuthEndpoints.StepUpHeaderName, grant);
        request.Headers.Add("Idempotency-Key", Guid.NewGuid().ToString());
        return client.SendAsync(request);
    }

    private protected static Task<HttpResponseMessage> ConfirmAsync(HttpClient client, string code) =>
        client.PostWithKeyAsync(ConfirmPath, Guid.NewGuid().ToString(), new { code });

    private protected static async Task<StartedEnrolment> ReadStartAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        return new StartedEnrolment(body.GetProperty("key").GetString()!, body.GetProperty("otpauthUri").GetString()!);
    }

    // The status and the problem title, read tolerantly, so a wrong answer
    // with an empty body or a JSON body that is not a problem shows its
    // status; a body that is not JSON at all still throws.
    private protected static async Task<(HttpStatusCode Status, string? Title)> TitleOf(HttpResponseMessage response) =>
        (response.StatusCode, await TitleIfAnyAsync(response));

    // An unenrolled user, signed in, with the HTTP enrolment's key and codes
    // registered so the harness signs them in with a code from then on.
    private protected async Task<(string Email, Guid AccountId, Guid UserId, HttpClient Client, TokenPairDto Session)> SignedInPlainAsync(bool asOwner = true)
    {
        var email = $"tf-enrol-{Guid.NewGuid():N}@test.local";
        var accountId = await Factory.SeedAccountWithUserAsync(email, asAdmin: asOwner);
        var session = await Factory.LoginAsync(email);
        return (email, accountId, await UserIdAsync(accountId, email), Factory.CreateAuthedClient(session.AccessToken), session);
    }

    // The problem title, or null when the body is empty or is JSON that is
    // not a problem, as when the route ran. A body that is not JSON throws.
    private static async Task<string?> TitleIfAnyAsync(HttpResponseMessage response)
    {
        var text = await response.Content.ReadAsStringAsync();
        if (string.IsNullOrWhiteSpace(text)) return null;
        using var body = JsonDocument.Parse(text);
        return body.RootElement.ValueKind == JsonValueKind.Object && body.RootElement.TryGetProperty("title", out var title)
            ? title.GetString()
            : null;
    }

    // Properties the host stamps on every event in a request. Anything else the
    // event carries, a scope's values included, must be a field its
    // log-redaction-policy row names.
    private protected static readonly HashSet<string> HostMetadata = ["RequestId", "RequestPath", "SourceContext"];

    // The event fires once with the fields its log-redaction-policy row names,
    // the client address only. Nothing the sink received during the request,
    // in any event's message, properties or exception, names the user or a
    // credential.
    private protected void AssertIdentityFree(string securityEvent, int before, string email, EnrolledFactor factor, string challenge, string code) =>
        AssertIdentityFree(securityEvent, before, allowAccountId: false,
            email, factor.UserId.ToString(), factor.UserId.ToString("N"), challenge, code);

    // Authenticated passkey refusals also carry AccountId from the request's
    // tenant log scope, never the user id, email, ceremony, credential JSON or
    // credential id. Every caller passes a credential JSON with a string id;
    // CredentialIdOf fails the test if it cannot read one.
    private protected void AssertPasskeyFailedIdentityFree(
        int before, string email, Guid userId, Guid ceremony, string credential, params string[] extraSecrets) =>
        AssertIdentityFree(SecurityEvents.PasskeyFailed, before, allowAccountId: true,
            [email, userId.ToString(), userId.ToString("N"), ceremony.ToString(), ceremony.ToString("N"), credential, CredentialIdOf(credential), .. extraSecrets]);

    private static string CredentialIdOf(string credentialJson)
    {
        using var doc = JsonDocument.Parse(credentialJson);
        Assert.Equal(JsonValueKind.Object, doc.RootElement.ValueKind);
        Assert.True(doc.RootElement.TryGetProperty("id", out var id), "credential JSON had no id property");
        Assert.Equal(JsonValueKind.String, id.ValueKind);
        var value = id.GetString();
        Assert.False(string.IsNullOrEmpty(value), "credential JSON had an empty id");
        return value;
    }

    private protected void AssertIdentityFree(string securityEvent, int before, bool allowAccountId, params string[] secrets)
    {
        var during = Factory.Sink.Events.Skip(before).ToList();
        var emitted = Assert.Single(during, e =>
            e.Properties.TryGetValue("SecurityEvent", out var value) && value is ScalarValue { Value: string name } && name == securityEvent);
        var expectedPolicyPrefix = securityEvent == SecurityEvents.SecondFactorChallengeExpired
            ? "`ClientIp` only."
            : "`ClientIp` only, besides the farm's `AccountId` on signed-in routes";
        Assert.StartsWith(expectedPolicyPrefix, PolicyFieldsFor(securityEvent));
        Assert.Equal(["ClientIp", "SecurityEvent"],
            emitted.Properties.Keys.Where(key => !HostMetadata.Contains(key) && (!allowAccountId || key != "AccountId")).Order());
        foreach (var logged in during)
        {
            var everything = $"{logged.RenderMessage()} {string.Join(" ", logged.Properties.Select(p => $"{p.Key}={p.Value}"))} {logged.Exception}";
            foreach (var secret in secrets)
                Assert.DoesNotContain(secret, everything, StringComparison.OrdinalIgnoreCase);
        }
    }

    // The last cell of the event's row in docs/security/log-redaction-policy.md.
    private protected static string PolicyFieldsFor(string securityEvent)
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "Cluckwork.slnx"))) dir = dir.Parent;
        Assert.NotNull(dir);
        var row = File.ReadLines(Path.Combine(dir.FullName, "docs", "security", "log-redaction-policy.md"))
            .Single(line => line.StartsWith($"| `{securityEvent}` |", StringComparison.Ordinal));
        return row.TrimEnd().TrimEnd('|').Split('|')[^1].Trim();
    }
    private protected static readonly string WrongPassword = "Aa1!" + Convert.ToHexString(RandomNumberGenerator.GetBytes(12));
    private protected static Task<HttpResponseMessage> ChangePasswordWithPasskeyAsync(
        HttpClient client, string currentPassword, string newPassword, Guid ceremony, string credentialJson) =>
        client.PostWithKeyAsync(ChangePasswordPath, Guid.NewGuid().ToString(), new
        {
            currentPassword,
            newPassword,
            passkey = new { ceremony, credential = Credential(credentialJson) },
        });

    private protected static async Task<HttpResponseMessage> ChangePasswordWithKeyAsync(
        HttpClient client, string currentPassword, string newPassword, SoftwareAuthenticator key)
    {
        var ceremony = await StartStepUpPasskeyAsync(client);
        return await ChangePasswordWithPasskeyAsync(client, currentPassword, newPassword, ceremony.Id, key.Assert(ceremony.Options));
    }
    private protected const string PasskeysPath = "/api/v1/auth/passkeys";

    private protected sealed record Ceremony(Guid Id, JsonElement Options);

    // An options route's answer: the ceremony row's id and the browser's options.
    private static async Task<Ceremony> CeremonyOf(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        return new Ceremony(body.GetProperty("ceremony").GetGuid(), body.GetProperty("options").Clone());
    }

    private protected static JsonElement Credential(string json) => JsonDocument.Parse(json).RootElement;

    private protected static async Task<Ceremony> StartPasskeyAsync(HttpClient client) =>
        await CeremonyOf(await client.PostAsync(PasskeysPath + "/options", null));

    // No Idempotency-Key: the prefix is on ResponseNotCacheable.
    private protected static Task<HttpResponseMessage> FinishPasskeyAsync(
        HttpClient client, string? grant, Guid ceremony, string credentialJson, string name = "Phone")
    {
        var request = new HttpRequestMessage(HttpMethod.Post, PasskeysPath)
        {
            Content = JsonContent.Create(new { ceremony, credential = Credential(credentialJson), name }),
        };
        if (grant is not null) request.Headers.Add(AuthEndpoints.StepUpHeaderName, grant);
        return client.SendAsync(request);
    }

    // The whole flow for a user who steps up with a passkey, or with the
    // password (and a code when they have the app).
    private protected async Task<HttpResponseMessage> RegisterPasskeyAsync(
        HttpClient client, SoftwareAuthenticator authenticator, string? code = null, SoftwareAuthenticator? passkey = null)
    {
        var grant = await GrantOf(passkey is not null
            ? await StepUpWithKeyAsync(client, passkey)
            : await StepUpAsync(client, TestHarness.Password, code));
        var ceremony = await StartPasskeyAsync(client);
        return await FinishPasskeyAsync(client, grant, ceremony.Id, authenticator.Attest(ceremony.Options));
    }

    // The ceremony table has no tenant, so a plain scope reads it.
    private protected async Task<T> CeremoniesAsync<T>(Func<AppDbContext, Task<T>> work)
    {
        using var scope = Factory.Services.CreateScope();
        return await work(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    private protected Task<bool> CeremonyExistsAsync(Guid ceremony) =>
        CeremoniesAsync(db => db.PasskeyCeremonies.AnyAsync(c => c.Id == ceremony));

    // G7.3: the refusals after the ceremony is consumed answer 400 with the
    // one body, register nothing, and leave the ceremony gone (G7.4).
    private protected async Task AssertRefusedPasskeyAttestationAsync(Func<JsonElement, string> attest)
    {
        var (_, accountId, userId, client, _) = await SignedInPlainAsync(asOwner: false);
        var grant = await GrantOf(await StepUpAsync(client, TestHarness.Password));
        var ceremony = await StartPasskeyAsync(client);
        var failed = Factory.EventsFor(SecurityEvents.PasskeyFailed).Count;

        var response = await FinishPasskeyAsync(client, grant, ceremony.Id, attest(ceremony.Options));

        Assert.Equal((HttpStatusCode.BadRequest, "Auth.PasskeyRefused"), await TitleOf(response));
        Assert.Equal((0, 0), await Factory.PasskeyStateAsync(accountId, userId));
        Assert.False(await CeremonyExistsAsync(ceremony.Id));
        Assert.Equal(failed + 1, Factory.EventsFor(SecurityEvents.PasskeyFailed).Count);
    }

    private protected static Task<HttpResponseMessage> RemovePasskeyAsync(HttpClient client, string id, string? grant)
    {
        var request = new HttpRequestMessage(HttpMethod.Delete, $"{PasskeysPath}/{id}");
        if (grant is not null) request.Headers.Add(Modules.Access.Auth.AuthEndpoints.StepUpHeaderName, grant);
        return client.SendAsync(request);
    }

    private protected Task<List<(string Id, string? Name)>> PasskeysOfAsync(Guid accountId, Guid userId) =>
        Factory.WithTenantScopeAsync(accountId, async db => (await db.UserPasskeys.AsNoTracking()
            .Where(p => p.UserId == userId).Select(p => new { p.CredentialId, p.Data.Name }).ToListAsync())
            .Select(p => (WebEncoders.Base64UrlEncode(p.CredentialId), p.Name)).OrderBy(p => p.Item1).ToList());

    // A user with the app and one passkey, signed in twice: the app user steps
    // up with the password and a code, so #1443 leaves these cases as they are.
    private protected async Task<(EnrolledFactor Factor, HttpClient Client, TokenPairDto Other, string PasskeyId)> AppUserWithPasskeyAsync()
    {
        var (email, factor) = await SeedEnrolledAsync(asOwner: false);
        var client = Factory.CreateAuthedClient((await Factory.LoginAsync(email)).AccessToken);
        await Factory.SeedPasskeysAsync(factor.AccountId, factor.UserId, 1);
        var other = await Factory.LoginAsync(email);
        return (factor, client, other, (await PasskeysOfAsync(factor.AccountId, factor.UserId)).Single().Id);
    }
    private protected const string SecondStepOptionsPath = TestHarness.SecondFactorPath + "/passkey-options";

    // A user with the app and one passkey, registered through the routes.
    private protected async Task<PasskeyUser> AppAndPasskeyUserAsync()
    {
        var (email, factor) = await SeedEnrolledAsync(asOwner: false);
        var client = Factory.CreateAuthedClient((await Factory.LoginAsync(email)).AccessToken);
        var key = new SoftwareAuthenticator();
        Assert.Equal(HttpStatusCode.Created, (await RegisterPasskeyAsync(client, key, factor.RecoveryCodes[0])).StatusCode);
        return new PasskeyUser(email, factor.AccountId, factor.UserId, key);
    }

    private protected async Task<Ceremony> StartSecondStepAsync(string challenge) =>
        await CeremonyOf(await Anonymous().PostAsJsonAsync(SecondStepOptionsPath, new { challenge }));

    private protected Task<HttpResponseMessage> PostPasskeyAnswerAsync(string challenge, Guid ceremony, string credentialJson) =>
        Anonymous().PostAsJsonAsync(TestHarness.SecondFactorPath,
            new { challenge, passkey = new { ceremony, credential = Credential(credentialJson) } });
    private protected const string PasskeyLoginPath = "/api/v1/auth/login/passkey";

    private protected sealed record PasskeyUser(string Email, Guid AccountId, Guid UserId, SoftwareAuthenticator Key);

    // A user with no app and one passkey, registered through the routes, in a
    // farm of their own.
    private protected async Task<PasskeyUser> PasskeyUserAsync(bool counts = false, bool asOwner = false)
    {
        var (email, accountId, userId, client, _) = await SignedInPlainAsync(asOwner: asOwner);
        var key = new SoftwareAuthenticator(counts: counts);
        Assert.Equal(HttpStatusCode.OK, (await RegisterPasskeyAsync(client, key)).StatusCode);
        return new PasskeyUser(email, accountId, userId, key);
    }

    private protected Task<uint> SignCountOfAsync(Guid accountId, Guid userId) =>
        Factory.WithTenantScopeAsync(accountId, db => db.UserPasskeys.AsNoTracking()
            .Where(p => p.UserId == userId).Select(p => p.Data.SignCount).SingleAsync());

    private protected HttpClient Anonymous() => Factory.CreateClient(TestHarness.Cookieless(Factory));

    private protected async Task<Ceremony> StartPasskeySignInAsync() =>
        await CeremonyOf(await Anonymous().PostAsync(PasskeyLoginPath + "/options", null));

    private protected Task<HttpResponseMessage> PasskeySignInAsync(
        Guid ceremony, string credentialJson, string? farmCode = null, HttpClient? client = null) =>
        (client ?? Anonymous()).PostAsJsonAsync(PasskeyLoginPath,
            new { ceremony, credential = Credential(credentialJson), farmCode });

    private protected async Task<HttpResponseMessage> SignInWithPasskeyAsync(SoftwareAuthenticator key, string? farmCode = null)
    {
        var ceremony = await StartPasskeySignInAsync();
        return await PasskeySignInAsync(ceremony.Id, key.Assert(ceremony.Options), farmCode);
    }

    private protected static (Guid UserId, Guid AccountId) SubjectOf(string accessToken)
    {
        var claims = new JwtSecurityTokenHandler().ReadJwtToken(accessToken).Claims.ToList();
        return (Guid.Parse(claims.Single(c => c.Type == "sub").Value), Guid.Parse(claims.Single(c => c.Type == "account_id").Value));
    }

    private protected static async Task AssertPasskeyRefusedAsync(HttpResponseMessage response, HttpStatusCode status = HttpStatusCode.Unauthorized)
    {
        Assert.Equal(status, response.StatusCode);
        var (code, title, detail) = await ProblemOf(response);
        Assert.Equal((status, PasskeyErrorCodes.Refused, "That passkey did not work. Try again."), (code, title, detail));
        Assert.False(response.Headers.Contains("Set-Cookie"), "a refused passkey set a cookie");
    }

    private protected Task SetUserAsync(Guid accountId, Guid userId, Action<ApplicationUser> change) =>
        Factory.WithTenantScopeAsync(accountId, async db =>
        {
            change(await db.Users.SingleAsync(u => u.Id == userId));
            await db.SaveChangesAsync();
        });
    private protected const string StepUpPasskeyOptionsPath = StepUpPath + "/passkey-options";

    // A user with no app and one passkey, signed in with the passkey, and that
    // session's client.
    private protected async Task<(PasskeyUser User, HttpClient Client, string Jwt)> SignedInPasskeyUserAsync(
        bool counts = false, bool asOwner = false)
    {
        var user = await PasskeyUserAsync(counts: counts, asOwner: asOwner);
        var jwt = (await TestHarness.ReadTokensAsync(await SignInWithPasskeyAsync(user.Key))).AccessToken;
        return (user, Factory.CreateAuthedClient(jwt), jwt);
    }

    private protected static async Task<Ceremony> StartStepUpPasskeyAsync(HttpClient client) =>
        await CeremonyOf(await client.PostAsync(StepUpPasskeyOptionsPath, null));

    private protected static Task<HttpResponseMessage> StepUpWithPasskeyAsync(HttpClient client, Guid ceremony, string credentialJson) =>
        client.PostWithKeyAsync(StepUpPath, Guid.NewGuid().ToString(),
            new { passkey = new { ceremony, credential = Credential(credentialJson) } });

    private protected static async Task<HttpResponseMessage> StepUpWithKeyAsync(HttpClient client, SoftwareAuthenticator key)
    {
        var ceremony = await StartStepUpPasskeyAsync(client);
        return await StepUpWithPasskeyAsync(client, ceremony.Id, key.Assert(ceremony.Options));
    }

    // One refused passkey of each kind for a finish that takes a step-up
    // ceremony: a replay of a used ceremony and its assertion (the key reports
    // sign count 0, as a synced passkey does), another user's ceremony,
    // another user's passkey, and an assertion without user verification.
    private protected async Task<(Guid Ceremony, string CredentialJson, PasskeyUser? Other)> RefusedStepUpProofAsync(
        string kind, PasskeyUser user, HttpClient client)
    {
        switch (kind)
        {
            case "replay":
            {
                var used = await StartStepUpPasskeyAsync(client);
                var assertion = user.Key.Assert(used.Options);
                Assert.Equal(HttpStatusCode.OK, (await StepUpWithPasskeyAsync(client, used.Id, assertion)).StatusCode);
                return (used.Id, assertion, null);
            }
            case "foreignCeremony":
            {
                var (otherUser, other, _) = await SignedInPasskeyUserAsync();
                var theirs = await StartStepUpPasskeyAsync(other);
                return (theirs.Id, user.Key.Assert(theirs.Options), otherUser);
            }
            case "foreignPasskey":
            {
                var (other, _, _) = await SignedInPasskeyUserAsync();
                var mine = await StartStepUpPasskeyAsync(client);
                return (mine.Id, other.Key.Assert(mine.Options), other);
            }
            case "noUserVerification":
            {
                var mine = await StartStepUpPasskeyAsync(client);
                return (mine.Id, user.Key.Assert(mine.Options, uv: false), null);
            }
            default:
                throw new ArgumentOutOfRangeException(nameof(kind), kind, null);
        }
    }

    private protected async Task<string> UnboundPasskeyAssertionAsync()
    {
        var key = new SoftwareAuthenticator();
        var unbound = await StartPasskeySignInAsync();
        return key.Assert(unbound.Options);
    }

    private protected async Task<Guid> SeedStepUpCeremonyAsync(Guid userId)
    {
        var id = Guid.NewGuid();
        await CeremoniesAsync(async db =>
        {
            db.PasskeyCeremonies.Add(new PasskeyCeremony
            {
                Id = id, Purpose = CeremonyPurpose.StepUp, UserId = userId,
                State = "state", ExpiresAt = Factory.Clock.GetUtcNow().AddMinutes(5),
            });
            return await db.SaveChangesAsync();
        });
        return id;
    }

    // Extra secrets beyond the caller's email/id and the signed credential's id
    // (which AssertPasskeyFailedIdentityFree parses from the assertion itself).
    private protected static string[] ForeignSecretsOf(string kind, PasskeyUser user, PasskeyUser? other) =>
        other is null ? [] : kind == "foreignPasskey"
            ? [other.Email, other.UserId.ToString(), other.UserId.ToString("N"), user.Key.Id]
            : [other.Email, other.UserId.ToString(), other.UserId.ToString("N"), other.Key.Id];

    // Cancels the request right after the code check or the confirm, before
    // the commit.
    private protected sealed class CancelAfterCheck(ITwoFactorCredentials inner, CancellationTokenSource cancel) : ITwoFactorCredentials
    {
        public async Task<FactorOutcome> VerifyCodeAsync(
            UserRowLock held, SecondFactorCode code, ProofBinding binding, CancellationToken ct)
        {
            var outcome = await inner.VerifyCodeAsync(held, code, binding, ct);
            await cancel.CancelAsync();
            return outcome;
        }

        public Task RecordAcceptanceAsync(UserRowLock held, ProofBinding binding) =>
            inner.RecordAcceptanceAsync(held, binding);

        public Task<EnrolmentStart> StartEnrolmentAsync(Guid accountId, Guid userId, CancellationToken ct, UserRowLock? held = null) =>
            inner.StartEnrolmentAsync(accountId, userId, ct, held);

        public async Task<ConfirmOutcome> ConfirmEnrolmentAsync(
            Guid accountId, Guid userId, SecondFactorCode.Totp code, CancellationToken ct, UserRowLock? held = null)
        {
            var outcome = await inner.ConfirmEnrolmentAsync(accountId, userId, code, ct, held);
            await cancel.CancelAsync();
            return outcome;
        }

        public Task<TwoFactorStatus> GetStatusAsync(Guid accountId, Guid userId, CancellationToken ct) =>
            inner.GetStatusAsync(accountId, userId, ct);

        public Task<IReadOnlyList<string>?> RegenerateRecoveryCodesAsync(Guid accountId, Guid userId, CancellationToken ct, UserRowLock? held = null) =>
            inner.RegenerateRecoveryCodesAsync(accountId, userId, ct, held);

        public Task<ClearOutcome> ClearAsync(Guid accountId, Guid userId, CancellationToken ct, UserRowLock? held = null) =>
            inner.ClearAsync(accountId, userId, ct, held);
    }
    private protected static readonly string NewPassword = "Aa1!" + Convert.ToHexString(RandomNumberGenerator.GetBytes(12));
    private protected Task<int> RecoveryCodesLeftAsync(EnrolledFactor factor) =>
        Factory.WithTenantScopeAsync(factor.AccountId, db => db.UserTokens.CountAsync(t =>
            t.UserId == factor.UserId && t.LoginProvider == "Cluckwork" && t.Name.StartsWith("RecoveryCode:")));

    private protected Task<List<string?>> RecoveryAuditDetailsAsync(EnrolledFactor factor) =>
        Factory.WithTenantScopeAsync(factor.AccountId, db => db.AuditEvents.AsNoTracking()
            .Where(e => e.EntityId == factor.UserId && e.Action == AuditActions.UserRecoveryCodeUsed)
            .Select(e => e.DetailsJson).ToListAsync());
    private protected sealed record FactorState(bool Enabled, int DailyFailures, DateTimeOffset? Since, int Epoch, bool MustChangePassword);

    private protected Task<FactorState> FactorStateAsync(Guid accountId, Guid userId) =>
        Factory.WithTenantScopeAsync(accountId, db => db.Users.AsNoTracking().Where(u => u.Id == userId)
            .Select(u => new FactorState(u.TwoFactorEnabled, u.SecondFactorFailures, u.SecondFactorFailuresSince,
                u.CredentialEpoch, u.MustChangePassword))
            .SingleAsync());

    // A farm with a signed-in Owner, who is unenrolled and steps up with the password.
    private protected async Task<(Guid AccountId, Guid OwnerId, HttpClient Owner)> FarmWithOwnerAsync()
    {
        var ownerEmail = $"tf-owner-{Guid.NewGuid():N}@test.local";
        var accountId = await Factory.SeedAccountWithUserAsync(ownerEmail);
        var owner = Factory.CreateAuthedClient((await Factory.LoginAsync(ownerEmail)).AccessToken);
        return (accountId, await UserIdAsync(accountId, ownerEmail), owner);
    }

    private protected async Task<string> OwnerGrantAsync(HttpClient owner) =>
        (await GrantOf(await StepUpAsync(owner, TestHarness.Password)))!;

    private protected async Task<(string Email, EnrolledFactor Factor)> EnrolledManagerAsync(Guid accountId)
    {
        var email = $"tf-{Guid.NewGuid():N}@test.local";
        await Factory.SeedUserAsync(accountId, email, Roles.Manager);
        return (email, await Factory.EnrolTwoFactorAsync(email));
    }
    private protected const string StepUpPath = "/api/v1/auth/step-up";

    // An enrolled user signed in through the code step, with that session's client.
    private protected async Task<(string Email, EnrolledFactor Factor, HttpClient Client)> SignedInEnrolledAsync()
    {
        var (email, factor) = await SeedEnrolledAsync();
        var session = await Factory.LoginAsync(email);
        return (email, factor, Factory.CreateAuthedClient(session.AccessToken));
    }

    // With an Idempotency-Key, so the route's not-cacheable entry is what keeps
    // a refused attempt's charge (G4.1).
    private protected static Task<HttpResponseMessage> StepUpAsync(HttpClient client, string password, string? code = null) =>
        client.PostWithKeyAsync(StepUpPath, Guid.NewGuid().ToString(),
            code is null ? new { password } : new { password, code });

    private protected static async Task<string?> GrantOf(HttpResponseMessage response) =>
        response.StatusCode == HttpStatusCode.OK
            ? (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("token").GetString()
            : null;

    private protected async Task<Result> ValidateGrantAsync(Guid accountId, Guid userId, string grant)
    {
        using var scope = Factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<IStepUpGrantService>().ValidateAsync(accountId, userId, grant);
    }

    // Stores a hash of the test password with fewer iterations than the host
    // uses, so the next password check rehashes it and saves.
    private protected Task<string> SeedWeakHashAsync(EnrolledFactor factor) =>
        SeedWeakHashAsync(factor.UserId);

    private protected async Task<string> SeedWeakHashAsync(Guid userId)
    {
        var weaker = new PasswordHasher<ApplicationUser>(Options.Create(new PasswordHasherOptions { IterationCount = 1_000 }));
        var hash = weaker.HashPassword(new ApplicationUser(), TestHarness.Password);
        using var scope = Factory.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users.Where(u => u.Id == userId)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.PasswordHash, hash));
        return hash;
    }

    // A weaker stored hash makes the next password check rehash and save under
    // UserRowLock (Lock #1); a concurrent writer lands between Lock #1 and
    // Lock #2 (second-factor verification).
    private protected async Task ArmConcurrentWriteBeforeSecondLockAsync(EnrolledFactor factor, bool rotateSecurityStamp)
    {
        await SeedWeakHashAsync(factor.UserId);
        var locks = 0;
        Factory.BeforeCommand.Arm("FOR NO KEY UPDATE", async () =>
        {
            if (Interlocked.Increment(ref locks) != 2)
                return;
            using var scope = Factory.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>().Database;
            var concurrencyStamp = Guid.NewGuid().ToString();
            if (rotateSecurityStamp)
                await db.ExecuteSqlInterpolatedAsync(
                    $"""UPDATE "AspNetUsers" SET "ConcurrencyStamp" = {concurrencyStamp}, "SecurityStamp" = {Guid.NewGuid().ToString("N")} WHERE "Id" = {factor.UserId}""");
            else
                await db.ExecuteSqlInterpolatedAsync(
                    $"""UPDATE "AspNetUsers" SET "ConcurrencyStamp" = {concurrencyStamp} WHERE "Id" = {factor.UserId}""");
        }, times: 2);
    }

    // Seeded directly: twenty wrong codes over HTTP would lock the account at the fifth.
    private protected async Task SpendBudgetAsync(EnrolledFactor factor, DateTimeOffset since)
    {
        using var scope = Factory.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users.Where(u => u.Id == factor.UserId)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.SecondFactorFailures, 20).SetProperty(u => u.SecondFactorFailuresSince, since));
    }

    private protected Task<List<string>> TwoFactorRowsAsync(Guid accountId, Guid userId) =>
        Factory.WithTenantScopeAsync(accountId, db => db.UserTokens
            .Where(t => t.UserId == userId && t.LoginProvider == "Cluckwork").Select(t => t.Name).ToListAsync());

    private protected Task<List<(Guid Actor, string? Details)>> AuditRowsAsync(Guid accountId, Guid userId, string action) =>
        Factory.WithTenantScopeAsync(accountId, async db => (await db.AuditEvents.AsNoTracking()
            .Where(e => e.EntityId == userId && e.Action == action)
            .Select(e => new { e.ActorUserId, e.DetailsJson }).ToListAsync())
            .Select(e => (e.ActorUserId, e.DetailsJson)).ToList());

    private protected Task<int> IdempotencyRecordsAsync(Guid accountId) =>
        Factory.WithTenantScopeAsync(accountId, db => db.IdempotencyRecords.CountAsync(r => r.AccountId == accountId));

    private protected Task<Guid> UserIdAsync(Guid accountId, string email) =>
        Factory.WithTenantScopeAsync(accountId, db => db.Users.Where(u => u.Email == email).Select(u => u.Id).SingleAsync());

    private protected Task<HttpResponseMessage> RefreshAsync(Guid accountId, string refreshToken) =>
        Factory.CreateClient(TestHarness.Cookieless(Factory)).PostRefreshAsync(refreshToken, expectedAccount: accountId.ToString());

    private protected async Task<HttpStatusCode> AppProbeAsync(string app)
    {
        using var probe = await ConnectedAppToken.Client(Factory, app).GetAsync(SecondFactorFactory.OAuthProbePath);
        return probe.StatusCode;
    }

    // Decision 8: a factor change revokes every refresh row but the acting
    // session's fresh one and disconnects every connected app (#1229), so the
    // app leaves the list rather than staying listed and refused. The epoch
    // bump alone refuses them, so the 401s cannot show this. Call it before
    // a connected-app probe, which revokes the token it is refused with.
    private protected async Task AssertEverySessionAndAppEndedAsync(Guid accountId, Guid userId, int freshRefreshRows)
    {
        var subject = userId.ToString();
        var (authorizations, tokens, refreshRows) = await Factory.WithTenantScopeAsync(accountId, async db => (
            await db.OAuthAuthorizations.CountAsync(a => a.Subject == subject && a.Status == Statuses.Valid),
            await db.OAuthTokens.CountAsync(t => t.Subject == subject && t.Status == Statuses.Valid),
            await db.RefreshTokens.CountAsync(t => t.UserId == userId && t.RevokedAt == null)));
        using var scope = Factory.Services.CreateScope().ResolveTenantAndActor(accountId, userId);
        var listed = await scope.ServiceProvider.GetRequiredService<IConnectedAppsContract>().ListConnectedAppsAsync(userId, CancellationToken.None);

        Assert.True(authorizations == 0, $"{authorizations} authorization(s) stayed valid");
        Assert.True(tokens == 0, $"{tokens} connected-app token(s) stayed valid");
        Assert.Empty(listed);
        Assert.Equal(freshRefreshRows, refreshRows);
    }

    // A started enrolment, so a clear has a pending payload to delete.
    private protected async Task StartEnrolmentAsync(Guid accountId, Guid userId)
    {
        using var scope = Factory.Services.CreateScope();
        scope.ServiceProvider.GetRequiredService<TenantContext>().Resolve(accountId);
        var credentials = scope.ServiceProvider.GetRequiredService<ITwoFactorCredentials>();
        await TestHarness.InTransactionAsync(scope.ServiceProvider.GetRequiredService<AppDbContext>(),
            ct => credentials.StartEnrolmentAsync(accountId, userId, ct));
    }
    public void Dispose()
    {
        Factory.Clock.Reset();
        Factory.CommitFault.Disarm();
        Factory.CommandFault.Disarm();
        // A hook still armed never fired, so the race its test claims never ran.
        var leftArmed = Factory.BeforeCommand.IsArmed;
        Factory.BeforeCommand.Disarm();
        Assert.False(leftArmed, "a BeforeCommand hook was left armed: its race never ran");
    }

    private protected sealed record UserCounters(int AccessFailed, int DailyFailures, long SignIns, long Watermark, DateTimeOffset? LockoutEnd);

    // An Owner by default; asOwner: false seeds a plain user, who may turn
    // two-factor off (#1281 forbids an Owner to).
    private protected async Task<(string Email, EnrolledFactor Factor)> SeedEnrolledAsync(bool asOwner = true)
    {
        var email = $"tf-{Guid.NewGuid():N}@test.local";
        await Factory.SeedAccountWithUserAsync(email, asAdmin: asOwner);
        return (email, await Factory.EnrolTwoFactorAsync(email));
    }

    private protected Task<UserCounters> CountersAsync(EnrolledFactor factor) => CountersAsync(factor.AccountId, factor.UserId);

    private protected Task<UserCounters> CountersAsync(Guid accountId, Guid userId) =>
        Factory.WithTenantScopeAsync(accountId, db => db.Users.AsNoTracking()
            .Where(u => u.Id == userId)
            .Select(u => new UserCounters(u.AccessFailedCount, u.SecondFactorFailures, u.SecondFactorSignIns,
                u.SecondFactorWatermark, u.LockoutEnd))
            .SingleAsync());

    private protected Task<int> RefreshRowsAsync(EnrolledFactor factor) =>
        Factory.WithTenantScopeAsync(factor.AccountId, db => db.RefreshTokens.CountAsync(t => t.UserId == factor.UserId));

    private protected string CodeAt(EnrolledFactor factor, int stepOffset) => CodeAt(factor.Key, stepOffset);

    private protected string CodeAt(string key, int stepOffset = 0) =>
        TotpMatcher.Compute(TotpMatcher.DecodeBase32(key), TotpMatcher.StepAt(Factory.Clock.GetUtcNow()) + stepOffset)
            .ToString("D6");

    // Six digits that match no step from -3 to +3, so they are a wrong guess
    // rather than a reuse.
    private protected string WrongCode(EnrolledFactor factor) => WrongCode(factor.Key);

    private protected string WrongCode(string key)
    {
        var near = Enumerable.Range(-3, 7).Select(offset => CodeAt(key, offset)).ToHashSet();
        string code;
        do code = RandomNumberGenerator.GetInt32(1_000_000).ToString("D6");
        while (near.Contains(code));
        return code;
    }

    private protected static async Task<(HttpStatusCode Status, string? Title, string? Detail)> ProblemOf(HttpResponseMessage response)
    {
        var body = await TestHarness.ReadProblemAsync(response);
        return (response.StatusCode, body.GetProperty("title").GetString(), body.GetProperty("detail").GetString());
    }

    private protected Task<HttpResponseMessage> PostCodeAsync(string challenge, string code) =>
        Factory.PostSecondFactorAsync(challenge, code);

    private protected async Task SupersedeAsync(string email)
    {
        using var scope = Factory.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<Cluckwork.Infrastructure.Persistence.AppDbContext>().Users
            .Where(u => u.Email == email)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.CredentialEpoch, u => u.CredentialEpoch + 1));
    }

    private protected async Task<HttpResponseMessage> GetMeAsync(string bearer)
    {
        var client = Factory.CreateClient(TestHarness.Cookieless(Factory));
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", bearer);
        return await client.GetAsync("/api/v1/me");
    }
}
