using System.Net;
using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Api.Modules.Commerce.Catalog;
using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Domain.Modules.Farm.Contracts;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Cluckwork.Api.IntegrationTests;

[Collection(IntegrationCollection.Name)]
public sealed class MeEndpointsTests(CluckworkWebApplicationFactory factory)
{
    private sealed record MeRow(
        Guid Id, string Email, string? Name, string Role, string? Language, string? PreferredStepperUnit);

    private async Task<HttpClient> ClientAsync(Guid accountId, string email, string? role)
    {
        await factory.SeedUserAsync(accountId, email, role);
        return factory.CreateAuthedClient(await factory.LoginForAccessTokenAsync(email));
    }

    [Fact]
    public async Task Get_me_returns_identity_with_null_language_by_default()
    {
        var owner = $"o-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(owner);
        var client = factory.CreateAuthedClient(await factory.LoginForAccessTokenAsync(owner));

        var me = await client.GetFromJsonAsync<MeRow>("/api/v1/me");

        Assert.NotNull(me);
        Assert.Equal(owner, me!.Email);
        Assert.Equal(Roles.Owner, me.Role); // seeded admin → "Admin"
        Assert.Null(me.Language);
    }

    [Fact]
    public async Task Get_me_is_open_to_read_only()
    {
        var owner = $"o-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(owner);
        var ro = $"ro-{Guid.NewGuid():N}@test.local";
        var client = await ClientAsync(accountId, ro, Roles.ReadOnly);

        var res = await client.GetAsync("/api/v1/me");

        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var me = await res.Content.ReadFromJsonAsync<MeRow>();
        Assert.Equal(Roles.ReadOnly, me!.Role);
    }

    private static readonly string[] EveryRole =
        [Roles.Owner, Roles.Manager, Roles.Sales, Roles.ReadOnly, "Worker"];

    [Theory]
    [MemberData(nameof(RoleCases))]
    public async Task Any_role_can_set_and_read_back_their_language(string roleCase)
    {
        var role = roleCase == "Worker" ? null : roleCase;
        var owner = $"o-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(owner);
        var email = $"u-{Guid.NewGuid():N}@test.local";
        var client = await ClientAsync(accountId, email, role);

        var put = await client.PutWithKeyAsync(
            "/api/v1/me/language", Guid.NewGuid().ToString(), new { language = "EN" });
        Assert.Equal(HttpStatusCode.NoContent, put.StatusCode);

        var me = await client.GetFromJsonAsync<MeRow>("/api/v1/me");
        Assert.Equal("en", me!.Language); // trimmed + lowercased
    }

    public static IEnumerable<object[]> RoleCases() =>
        EveryRole.Select(r => new object[] { r });

    [Fact]
    public async Task Language_is_trimmed_and_lowercased_end_to_end()
    {
        var email = $"o-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(email);
        var client = factory.CreateAuthedClient(await factory.LoginForAccessTokenAsync(email));

        var put = await client.PutWithKeyAsync(
            "/api/v1/me/language", Guid.NewGuid().ToString(), new { language = " EN " });
        Assert.Equal(HttpStatusCode.NoContent, put.StatusCode);

        var me = await client.GetFromJsonAsync<MeRow>("/api/v1/me");
        Assert.Equal("en", me!.Language);
    }

    [Fact]
    public async Task Null_clears_the_language()
    {
        var email = $"o-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(email);
        var client = factory.CreateAuthedClient(await factory.LoginForAccessTokenAsync(email));

        await client.PutWithKeyAsync("/api/v1/me/language", Guid.NewGuid().ToString(), new { language = "fr" });
        var setRes = await client.PutWithKeyAsync(
            "/api/v1/me/language", Guid.NewGuid().ToString(), new { language = (string?)null });
        Assert.Equal(HttpStatusCode.NoContent, setRes.StatusCode);

        var me = await client.GetFromJsonAsync<MeRow>("/api/v1/me");
        Assert.Null(me!.Language);
    }

    [Theory]
    [InlineData("en-US")]   // regional variant, not a primary subtag
    [InlineData("")]        // empty is not another null
    [InlineData("   ")]     // whitespace collapses to empty
    [InlineData("abcdefghi")] // 9 letters > max 8
    [InlineData("en1")]     // non-letter
    public async Task Malformed_language_is_a_coded_400(string bad)
    {
        var email = $"o-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(email);
        var client = factory.CreateAuthedClient(await factory.LoginForAccessTokenAsync(email));

        var res = await client.PutWithKeyAsync(
            "/api/v1/me/language", Guid.NewGuid().ToString(), new { language = bad });

        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        using var doc = System.Text.Json.JsonDocument.Parse(await res.Content.ReadAsStringAsync());
        var codes = doc.RootElement.GetProperty("errorCodes").GetProperty("Language");
        Assert.Equal("Me.Language.Format", codes[0].GetString());
        // Index-aligned with errors.
        var errors = doc.RootElement.GetProperty("errors").GetProperty("Language");
        Assert.Equal(errors.GetArrayLength(), codes.GetArrayLength());
    }

    [Fact]
    public async Task Absent_field_is_a_400()
    {
        var email = $"o-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(email);
        var client = factory.CreateAuthedClient(await factory.LoginForAccessTokenAsync(email));

        // {} — the required field is missing (a malformed body, not a clear).
        var res = await client.PutWithKeyAsync(
            "/api/v1/me/language", Guid.NewGuid().ToString(), new { });

        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    // #444 — same shape as the /language block above.

    [Fact]
    public async Task Get_me_returns_null_stepper_unit_by_default()
    {
        var owner = $"o-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(owner);
        var client = factory.CreateAuthedClient(await factory.LoginForAccessTokenAsync(owner));

        var me = await client.GetFromJsonAsync<MeRow>("/api/v1/me");

        Assert.Null(me!.PreferredStepperUnit);
    }

    [Theory]
    [MemberData(nameof(RoleCases))]
    public async Task Any_role_can_set_and_read_back_their_stepper_unit(string roleCase)
    {
        var role = roleCase == "Worker" ? null : roleCase;
        var owner = $"o-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(owner);
        var email = $"u-{Guid.NewGuid():N}@test.local";
        var client = await ClientAsync(accountId, email, role);

        var put = await client.PutWithKeyAsync(
            "/api/v1/me/stepper-unit", Guid.NewGuid().ToString(), new { unit = "Tray" });
        Assert.Equal(HttpStatusCode.NoContent, put.StatusCode);

        var me = await client.GetFromJsonAsync<MeRow>("/api/v1/me");
        Assert.Equal("Tray", me!.PreferredStepperUnit);
    }

    [Fact]
    public async Task Stepper_unit_is_stored_and_returned_by_canonical_name()
    {
        var email = $"o-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(email);
        var client = factory.CreateAuthedClient(await factory.LoginForAccessTokenAsync(email));

        var put = await client.PutWithKeyAsync(
            "/api/v1/me/stepper-unit", Guid.NewGuid().ToString(), new { unit = "  tRaY  " });
        Assert.Equal(HttpStatusCode.NoContent, put.StatusCode);

        var me = await client.GetFromJsonAsync<System.Text.Json.JsonElement>("/api/v1/me");
        Assert.Equal("Tray", me.GetProperty("preferredStepperUnit").GetString());
        var stored = await factory.WithTenantScopeAsync(accountId, db =>
            db.Users.Where(u => u.AccountId == accountId && u.Email == email)
                .Select(u => u.PreferredStepperUnit).SingleAsync());
        Assert.Equal("Tray", stored);
    }

    [Fact]
    public async Task Deactivation_preserves_the_override_but_blocks_reselection_only_on_that_farm()
    {
        var email = $"o-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(email);
        var client = factory.CreateAuthedClient(await factory.LoginForAccessTokenAsync(email));
        var otherEmail = $"o-{Guid.NewGuid():N}@test.local";
        await factory.SeedAccountWithUserAsync(otherEmail);
        var other = factory.CreateAuthedClient(await factory.LoginForAccessTokenAsync(otherEmail));

        Assert.Equal(HttpStatusCode.NoContent, (await SetUnit(client, "Tray")).StatusCode);
        var conversions = await client.GetFromJsonAsync<EggUnitConversionResponse[]>("/api/v1/egg-unit-conversions");
        var tray = conversions!.Single(c => c.UnitCode == "Tray");
        var update = await client.PutWithKeyAsync(
            $"/api/v1/egg-unit-conversions/{tray.Id}", Guid.NewGuid().ToString(),
            new { tray.Version, tray.EggsPerUnit, active = false });
        Assert.Equal(HttpStatusCode.NoContent, update.StatusCode);

        var me = await client.GetFromJsonAsync<MeRow>("/api/v1/me");
        Assert.Equal("Tray", me!.PreferredStepperUnit);
        Assert.Equal(HttpStatusCode.NoContent, (await SetUnit(client, "Dozen")).StatusCode);
        var refused = await SetUnit(client, "Tray");
        Assert.Equal(HttpStatusCode.UnprocessableEntity, refused.StatusCode);
        var problem = await refused.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
        Assert.Equal("Me.StepperUnit.NoUnitConversion", problem.GetProperty("title").GetString());
        Assert.Equal(HttpStatusCode.NoContent, (await SetUnit(other, "Tray")).StatusCode);

        using var scope = factory.Services.CreateScope();
        scope.ServiceProvider.GetRequiredService<TenantContext>().Resolve(accountId);
        var profiles = scope.ServiceProvider.GetRequiredService<IUserProfileContract>();
        var inactive = await profiles.SetStepperUnitAsync(new("Tray"), accountId, me.Id, default);
        Assert.Equal("Me.StepperUnit.NoUnitConversion", inactive.Error.Code);
        Assert.Equal("Dozen", (await client.GetFromJsonAsync<MeRow>("/api/v1/me"))!.PreferredStepperUnit);

        static Task<HttpResponseMessage> SetUnit(HttpClient client, string unit) =>
            client.PutWithKeyAsync("/api/v1/me/stepper-unit", Guid.NewGuid().ToString(), new { unit });
    }

    [Fact]
    public async Task Profile_contract_rejects_malformed_units_and_foreign_users_without_writing()
    {
        var email = $"o-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(email);
        var otherAccountId = await factory.SeedAccountWithUserAsync($"o-{Guid.NewGuid():N}@test.local");
        using var scope = factory.Services.CreateScope();
        scope.ServiceProvider.GetRequiredService<TenantContext>().Resolve(accountId);
        var profiles = scope.ServiceProvider.GetRequiredService<IUserProfileContract>();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var userId = await db.Users.Where(u => u.AccountId == accountId).Select(u => u.Id).SingleAsync();
        var otherId = await factory.WithTenantScopeAsync(otherAccountId, otherDb =>
            otherDb.Users.Where(u => u.AccountId == otherAccountId).Select(u => u.Id).SingleAsync());

        foreach (var unit in new[] { "0", "9", "Individual,Dozen" })
        {
            var malformed = await profiles.SetStepperUnitAsync(new(unit), accountId, userId, default);
            Assert.Equal("Me.StepperUnit.Format", malformed.Error.Code);
        }

        var foreign = await profiles.SetStepperUnitAsync(new("Tray"), accountId, otherId, default);
        Assert.Equal("Users.NotFound", foreign.Error.Code);
        Assert.Null(await profiles.GetUserAsync(accountId, otherId, default));
        Assert.Null((await profiles.GetUserAsync(accountId, userId, default))!.PreferredStepperUnit);
        var otherUnit = await factory.WithTenantScopeAsync(otherAccountId, otherDb =>
            otherDb.Users.Where(u => u.AccountId == otherAccountId && u.Id == otherId)
                .Select(u => u.PreferredStepperUnit).SingleAsync());
        Assert.Null(otherUnit);
    }

    [Fact]
    public async Task Null_clears_the_stepper_unit()
    {
        var email = $"o-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(email);
        var client = factory.CreateAuthedClient(await factory.LoginForAccessTokenAsync(email));

        var set = await client.PutWithKeyAsync(
            "/api/v1/me/stepper-unit", Guid.NewGuid().ToString(), new { unit = "Tray" });
        Assert.Equal(HttpStatusCode.NoContent, set.StatusCode);
        var clearRes = await client.PutWithKeyAsync(
            "/api/v1/me/stepper-unit", Guid.NewGuid().ToString(), new { unit = (string?)null });
        Assert.Equal(HttpStatusCode.NoContent, clearRes.StatusCode);

        var me = await client.GetFromJsonAsync<MeRow>("/api/v1/me");
        Assert.Null(me!.PreferredStepperUnit);
    }

    [Theory]
    [InlineData("")]
    [InlineData("Bushel")]     // not a defined EggUnit name
    [InlineData("0")]          // numeric enum values are not the wire contract
    [InlineData("9")]          // undefined numeric values round-trip as numbers
    [InlineData("Individual,Dozen")] // parses to a defined unit, Dozen
    [InlineData("Tray,Case")]  // Enum.TryParse ORs comma lists together (#159-class)
    public async Task Malformed_unit_is_a_coded_400(string bad)
    {
        var email = $"o-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(email);
        var client = factory.CreateAuthedClient(await factory.LoginForAccessTokenAsync(email));

        var res = await client.PutWithKeyAsync(
            "/api/v1/me/stepper-unit", Guid.NewGuid().ToString(), new { unit = bad });

        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        using var doc = System.Text.Json.JsonDocument.Parse(await res.Content.ReadAsStringAsync());
        var codes = doc.RootElement.GetProperty("errorCodes").GetProperty("Unit");
        Assert.Equal("Me.StepperUnit.Format", codes[0].GetString());
    }

    [Fact]
    public async Task Absent_stepper_unit_field_is_a_400()
    {
        var email = $"o-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(email);
        var client = factory.CreateAuthedClient(await factory.LoginForAccessTokenAsync(email));

        var res = await client.PutWithKeyAsync(
            "/api/v1/me/stepper-unit", Guid.NewGuid().ToString(), new { });

        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    // A defined EggUnit name with no active conversion for this account. #283's
    // base reference data seeds Individual/Dozen/Flat/Tray/Carton/Case; "Other"
    // is the one EggUnit member deliberately left unseeded (spec §9.7's Other
    // is a farm-defined catch-all, not a curated default) — a genuine, always-
    // reproducible "not configured" case rather than one this test has to seed.
    [Fact]
    public async Task Unit_with_no_active_conversion_is_a_422()
    {
        var email = $"o-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(email);
        var client = factory.CreateAuthedClient(await factory.LoginForAccessTokenAsync(email));

        var res = await client.PutWithKeyAsync(
            "/api/v1/me/stepper-unit", Guid.NewGuid().ToString(), new { unit = "Other" });

        Assert.Equal((HttpStatusCode)422, res.StatusCode);
        using var doc = System.Text.Json.JsonDocument.Parse(await res.Content.ReadAsStringAsync());
        Assert.Equal("Me.StepperUnit.NoUnitConversion", doc.RootElement.GetProperty("title").GetString());

        // Refused, so the preference must still read back as unset.
        var me = await client.GetFromJsonAsync<MeRow>("/api/v1/me");
        Assert.Null(me!.PreferredStepperUnit);
    }
}
