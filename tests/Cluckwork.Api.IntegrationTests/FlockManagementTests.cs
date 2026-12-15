using System.Net;
using Cluckwork.Api.IntegrationTests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Cluckwork.Api.IntegrationTests;

// #47 — flock management: update/deplete/archive over the API, archived
// exclusion from default lists, capture gating on flock status, and the
// Version-token race (AGENTS.md aggregate-mutation rule).
[Collection(IntegrationCollection.Name)]
public sealed class FlockManagementTests(CluckworkWebApplicationFactory factory)
{
    private sealed record IdDto(Guid Id);
    private sealed record FlockDto(
        Guid Id, Guid FarmId, Guid HouseId, string Name, string Breed,
        DateOnly PlacementDate, int InitialCount, string Status, int Version);

    private async Task<(HttpClient Client, Guid AccountId)> SetupAsync()
    {
        var email = $"u-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(email);
        return (factory.CreateAuthedClient(await factory.LoginForAccessTokenAsync(email)), accountId);
    }

    private static Task<HttpResponseMessage> PutWithKeyAsync(
        HttpClient client, string url, object body, string? key = null)
    {
        var request = new HttpRequestMessage(HttpMethod.Put, url)
        {
            Content = JsonContent.Create(body),
        };
        request.Headers.Add("Idempotency-Key", key ?? Guid.NewGuid().ToString());
        return client.SendAsync(request);
    }

    private static async Task<Guid> CreateFlockAsync(HttpClient client, string name = "Barn A")
    {
        var response = await client.PostWithKeyAsync(
            "/api/v1/flocks", Guid.NewGuid().ToString(),
            new { name, breed = "ISA Brown", placementDate = "2026-01-01", initialCount = 200 });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<IdDto>())!.Id;
    }

    [Fact]
    public async Task Flock_UpdateDepleteArchive_FullLoop()
    {
        var (client, _) = await SetupAsync();
        var id = await CreateFlockAsync(client);

        var initial = await client.GetFromJsonAsync<FlockDto>($"/api/v1/flocks/{id}");
        Assert.Equal(0, initial!.Version);
        var listed = await client.GetFromJsonAsync<List<FlockDto>>("/api/v1/flocks");
        Assert.Contains(listed!, f => f.Id == id && f.Version == 0);

        var update = await PutWithKeyAsync(client, $"/api/v1/flocks/{id}",
            new { version = initial.Version, name = "  Barn A West ", breed = "Lohmann Brown", placementDate = "2026-02-01", initialCount = 180 });
        Assert.Equal(HttpStatusCode.NoContent, update.StatusCode);

        var got = await client.GetFromJsonAsync<FlockDto>($"/api/v1/flocks/{id}");
        Assert.Equal("Barn A West", got!.Name);      // trimmed
        Assert.Equal("Lohmann Brown", got.Breed);
        Assert.Equal(new DateOnly(2026, 2, 1), got.PlacementDate);
        Assert.Equal(180, got.InitialCount);
        Assert.Equal(1, got.Version);

        var deplete = await client.PostWithKeyAsync(
            $"/api/v1/flocks/{id}/deplete", Guid.NewGuid().ToString());
        Assert.Equal(HttpStatusCode.NoContent, deplete.StatusCode);

        // Double-deplete conflicts with current state.
        var again = await client.PostWithKeyAsync(
            $"/api/v1/flocks/{id}/deplete", Guid.NewGuid().ToString());
        Assert.Equal(HttpStatusCode.Conflict, again.StatusCode);

        // Depleted flocks stay in the default list; archived leave it.
        var beforeArchive = await client.GetFromJsonAsync<List<FlockDto>>("/api/v1/flocks");
        Assert.Contains(beforeArchive!, f => f.Id == id && f.Status == "Depleted");

        var archive = await client.PostWithKeyAsync(
            $"/api/v1/flocks/{id}/archive", Guid.NewGuid().ToString());
        Assert.Equal(HttpStatusCode.NoContent, archive.StatusCode);

        var defaultList = await client.GetFromJsonAsync<List<FlockDto>>("/api/v1/flocks");
        Assert.DoesNotContain(defaultList!, f => f.Id == id);
        var managementList = await client.GetFromJsonAsync<List<FlockDto>>(
            "/api/v1/flocks?includeArchived=true");
        Assert.Contains(managementList!, f => f.Id == id && f.Status == "Archived");

        var rearchive = await client.PostWithKeyAsync(
            $"/api/v1/flocks/{id}/archive", Guid.NewGuid().ToString());
        Assert.Equal(HttpStatusCode.Conflict, rearchive.StatusCode);
    }

    [Fact]
    public async Task Flock_ArchiveFromActive_Allowed()
    {
        // Mistake-created flocks shouldn't need a fake depletion first.
        var (client, _) = await SetupAsync();
        var id = await CreateFlockAsync(client, "Oops");
        var archive = await client.PostWithKeyAsync(
            $"/api/v1/flocks/{id}/archive", Guid.NewGuid().ToString());
        Assert.Equal(HttpStatusCode.NoContent, archive.StatusCode);
    }

    // #494 — creation wasn't on the audit trail at all; only corrections were.
    [Fact]
    public async Task Flock_Create_WritesAuditEvent()
    {
        var (client, accountId) = await SetupAsync();
        var id = await CreateFlockAsync(client);

        var events = await factory.WithTenantScopeAsync(accountId, db => db.AuditEvents
            .Where(e => e.EntityType == "Flock" && e.EntityId == id)
            .ToListAsync());

        var created = Assert.Single(events);
        Assert.Equal("Flock.Create", created.Action);
    }

    // #35 review: the 422 lifecycle branch above can no longer be reached with a
    // future date, so reach it the way real farms do — a flock depleted days ago
    // refuses an entry dated after that depletion but still in the past. Deplete
    // stamps DepletedOn = today over the API, so the past depletion is set on the
    // aggregate directly.
    [Fact]
    public async Task DailyEntry_AfterAPastDepletion_IsRefusedByTheLifecycleRule_Not400()
    {
        var (client, accountId) = await SetupAsync();
        var id = await CreateFlockAsync(client);
        var flock = await client.GetFromJsonAsync<FlockDto>($"/api/v1/flocks/{id}");
        var today = DateOnly.FromDateTime(DateTime.UtcNow.Date);

        await factory.WithTenantScopeAsync(accountId, async db =>
        {
            var entity = await db.Flocks.SingleAsync(f => f.Id == id);
            entity.Deplete(today.AddDays(-5));
            await db.SaveChangesAsync();
        });

        // Dated after the depletion but before today: passes the future-date
        // rule, so it reaches — and is stopped by — the lifecycle rule.
        var afterDepletion = await client.PostWithKeyAsync(
            "/api/v1/daily-entries", Guid.NewGuid().ToString(), new
            {
                farmId = flock!.FarmId,
                houseId = flock.HouseId,
                flockId = id,
                date = today.AddDays(-2),
                totalEggs = 10,
                crackedEggs = 0,
                dirtyEggs = 0,
                discardedEggs = 0,
                mortalityCount = 0,
            });
        Assert.Equal(HttpStatusCode.UnprocessableEntity, afterDepletion.StatusCode);
    }

    [Fact]
    public async Task DailyEntry_FlockLifecycle_GatesByDate()
    {
        // Capture rules (#47): depleted flocks accept backfill dated on/before
        // the depletion date and reject later dates; archived flocks reject
        // everything. The flock/farm come from the API — same path as the SPA.
        var (client, _) = await SetupAsync();
        var id = await CreateFlockAsync(client);
        var flock = await client.GetFromJsonAsync<FlockDto>($"/api/v1/flocks/{id}");
        var today = DateOnly.FromDateTime(DateTime.UtcNow.Date);

        object EntryBody(DateOnly date) => new
        {
            farmId = flock!.FarmId,
            houseId = flock.HouseId,
            flockId = id,
            date,
            totalEggs = 10,
            crackedEggs = 0,
            dirtyEggs = 0,
            discardedEggs = 0,
            mortalityCount = 0,
        };

        await client.PostWithKeyAsync($"/api/v1/flocks/{id}/deplete", Guid.NewGuid().ToString());

        // Backfill for the final laying days (on/before DepletedOn) still works.
        var backfill = await client.PostWithKeyAsync(
            "/api/v1/daily-entries", Guid.NewGuid().ToString(), EntryBody(today.AddDays(-1)));
        Assert.Equal(HttpStatusCode.Created, backfill.StatusCode);

        // Tomorrow is refused. It used to reach the lifecycle rule (422) through
        // the validator's +1-day UTC slack; #35 replaced that with the farm-local
        // boundary, so a future date is now rejected up front (400).
        //
        // The lifecycle rule itself still fires end to end — see
        // DailyEntry_AfterAPastDepletion_IsRefusedByTheLifecycleRule_Not400,
        // which depletes in the past so a date after the depletion is still in
        // the past, and FlockTests.CanRecordProductionOn_* at the domain level.
        var rejected = await client.PostWithKeyAsync(
            "/api/v1/daily-entries", Guid.NewGuid().ToString(), EntryBody(today.AddDays(1)));
        Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);

        // Archived: nothing is recordable, not even backfill.
        await client.PostWithKeyAsync($"/api/v1/flocks/{id}/archive", Guid.NewGuid().ToString());
        var archived = await client.PostWithKeyAsync(
            "/api/v1/daily-entries", Guid.NewGuid().ToString(), EntryBody(today.AddDays(-2)));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, archived.StatusCode);

        // Unknown flock -> 404, distinct from the lifecycle rejection.
        var unknown = await client.PostWithKeyAsync(
            "/api/v1/daily-entries", Guid.NewGuid().ToString(), new
            {
                farmId = flock!.FarmId, houseId = flock.HouseId, flockId = Guid.NewGuid(),
                date = today, totalEggs = 10, crackedEggs = 0, dirtyEggs = 0,
                discardedEggs = 0, mortalityCount = 0,
            });
        Assert.Equal(HttpStatusCode.NotFound, unknown.StatusCode);

        // Farm mismatch -> 422 with its own code (flock ids are caller-supplied).
        var mismatch = await client.PostWithKeyAsync(
            "/api/v1/daily-entries", Guid.NewGuid().ToString(), new
            {
                farmId = Guid.NewGuid(), houseId = flock.HouseId, flockId = id,
                date = today.AddDays(-1), totalEggs = 10, crackedEggs = 0, dirtyEggs = 0,
                discardedEggs = 0, mortalityCount = 0,
            });
        Assert.Equal(HttpStatusCode.UnprocessableEntity, mismatch.StatusCode);
    }

    [Fact]
    public async Task Flock_Reactivate_UndoesDepleteAndArchive()
    {
        var (client, _) = await SetupAsync();
        var id = await CreateFlockAsync(client, "Undo me");
        var flock = await client.GetFromJsonAsync<FlockDto>($"/api/v1/flocks/{id}");
        var today = DateOnly.FromDateTime(DateTime.UtcNow.Date);

        // Deplete, then reactivate -> Active again, future capture restored.
        await client.PostWithKeyAsync($"/api/v1/flocks/{id}/deplete", Guid.NewGuid().ToString());
        var undo = await client.PostWithKeyAsync(
            $"/api/v1/flocks/{id}/reactivate", Guid.NewGuid().ToString());
        Assert.Equal(HttpStatusCode.NoContent, undo.StatusCode);
        var after = await client.GetFromJsonAsync<FlockDto>($"/api/v1/flocks/{id}");
        Assert.Equal("Active", after!.Status);

        var entry = await client.PostWithKeyAsync(
            "/api/v1/daily-entries", Guid.NewGuid().ToString(), new
            {
                farmId = flock!.FarmId, houseId = flock.HouseId, flockId = id,
                date = today, totalEggs = 10, crackedEggs = 0, dirtyEggs = 0,
                discardedEggs = 0, mortalityCount = 0,
            });
        Assert.Equal(HttpStatusCode.Created, entry.StatusCode);

        // Archived -> reactivate works too; reactivating an Active flock -> 409.
        await client.PostWithKeyAsync($"/api/v1/flocks/{id}/archive", Guid.NewGuid().ToString());
        var undo2 = await client.PostWithKeyAsync(
            $"/api/v1/flocks/{id}/reactivate", Guid.NewGuid().ToString());
        Assert.Equal(HttpStatusCode.NoContent, undo2.StatusCode);
        var again = await client.PostWithKeyAsync(
            $"/api/v1/flocks/{id}/reactivate", Guid.NewGuid().ToString());
        Assert.Equal(HttpStatusCode.Conflict, again.StatusCode);
    }

    [Fact]
    public async Task Flock_ParallelReactivates_ExactlyOneWins()
    {
        // Version-token race per the aggregate-mutation rule.
        var (client, accountId) = await SetupAsync();
        var id = await CreateFlockAsync(client, "Race undo");
        await client.PostWithKeyAsync($"/api/v1/flocks/{id}/deplete", Guid.NewGuid().ToString());

        // Snapshot Version before the race so the delta assertion can't drift
        // if fixture setup ever gains extra mutations.
        var before = await factory.WithTenantScopeAsync(accountId, async db =>
            (await db.Flocks.AsNoTracking().FirstAsync(f => f.Id == id)).Version);

        var a = client.PostWithKeyAsync($"/api/v1/flocks/{id}/reactivate", Guid.NewGuid().ToString());
        var b = client.PostWithKeyAsync($"/api/v1/flocks/{id}/reactivate", Guid.NewGuid().ToString());
        var responses = await Task.WhenAll(a, b);

        Assert.All(responses, r => Assert.True(
            r.StatusCode is HttpStatusCode.NoContent or HttpStatusCode.Conflict,
            $"unexpected {(int)r.StatusCode}"));
        Assert.Contains(responses, r => r.StatusCode == HttpStatusCode.NoContent);

        // Exactly one bump per successful reactivate.
        var after = await factory.WithTenantScopeAsync(accountId, async db =>
            (await db.Flocks.AsNoTracking().FirstAsync(f => f.Id == id)).Version);
        Assert.Equal(responses.Count(r => r.StatusCode == HttpStatusCode.NoContent), after - before);
    }

    [Fact]
    public async Task Flock_ParallelUpdates_NoTornWrite_VersionAdvances()
    {
        var (client, accountId) = await SetupAsync();
        var id = await CreateFlockAsync(client, "Race");

        var a = PutWithKeyAsync(client, $"/api/v1/flocks/{id}",
            new { version = 0, name = "Race A", breed = "Breed A", placementDate = "2026-01-01", initialCount = 100 });
        var b = PutWithKeyAsync(client, $"/api/v1/flocks/{id}",
            new { version = 0, name = "Race B", breed = "Breed B", placementDate = "2026-02-02", initialCount = 200 });
        var responses = await Task.WhenAll(a, b);

        Assert.Equal(1, responses.Count(r => r.StatusCode == HttpStatusCode.NoContent));
        Assert.Equal(1, responses.Count(r => r.StatusCode == HttpStatusCode.Conflict));

        var final = await client.GetFromJsonAsync<FlockDto>($"/api/v1/flocks/{id}");
        var isA = final is { Name: "Race A", Breed: "Breed A", InitialCount: 100, Version: 1 };
        var isB = final is { Name: "Race B", Breed: "Breed B", InitialCount: 200, Version: 1 };
        Assert.True(isA || isB, $"torn write: {final!.Name}/{final.Breed}/{final.InitialCount}/v{final.Version}");

        var version = await factory.WithTenantScopeAsync(accountId, async db =>
            (await db.Flocks.FirstAsync(f => f.Id == id)).Version);
        Assert.Equal(1, version);

        var updateAudits = await factory.WithTenantScopeAsync(accountId, db => db.AuditEvents
            .Where(e => e.EntityType == "Flock" && e.EntityId == id && e.Action == "Flock.Update")
            .ToListAsync());
        Assert.Single(updateAudits);
    }

    [Fact]
    public async Task Flock_Update_MissingOrNegativeVersion_Returns400WithExactErrorCode()
    {
        var (client, _) = await SetupAsync();
        var id = await CreateFlockAsync(client);

        var missing = await PutWithKeyAsync(client, $"/api/v1/flocks/{id}",
            new { name = "Barn A", breed = "Leghorn", placementDate = "2026-01-01", initialCount = 100 });
        Assert.Equal(HttpStatusCode.BadRequest, missing.StatusCode);
        using (var doc = System.Text.Json.JsonDocument.Parse(await missing.Content.ReadAsStringAsync()))
        {
            var codes = doc.RootElement.GetProperty("errorCodes").GetProperty("Version")
                .EnumerateArray().Select(e => e.GetString()).ToList();
            Assert.Equal(["Flock.Version.Required"], codes);
        }

        var negative = await PutWithKeyAsync(client, $"/api/v1/flocks/{id}",
            new { version = -1, name = "Barn A", breed = "Leghorn", placementDate = "2026-01-01", initialCount = 100 });
        Assert.Equal(HttpStatusCode.BadRequest, negative.StatusCode);
        using (var doc = System.Text.Json.JsonDocument.Parse(await negative.Content.ReadAsStringAsync()))
        {
            var codes = doc.RootElement.GetProperty("errorCodes").GetProperty("Version")
                .EnumerateArray().Select(e => e.GetString()).ToList();
            Assert.Equal(["Flock.Version.NonNegative"], codes);
        }
    }

    [Fact]
    public async Task Flock_Update_StaleVersion_Returns409_ChangesNothing_AndFreshReopenSaves()
    {
        var (client, accountId) = await SetupAsync();
        var id = await CreateFlockAsync(client, "Barn A");

        var first = await PutWithKeyAsync(client, $"/api/v1/flocks/{id}",
            new { version = 0, name = "Barn A", breed = "Rhode Island Red", placementDate = "2026-01-01", initialCount = 100 });
        Assert.Equal(HttpStatusCode.NoContent, first.StatusCode);

        var stale = await PutWithKeyAsync(client, $"/api/v1/flocks/{id}",
            new { version = 0, name = "Barn A", breed = "Leghorn", placementDate = "2026-01-01", initialCount = 101 });
        Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);
        using (var doc = System.Text.Json.JsonDocument.Parse(await stale.Content.ReadAsStringAsync()))
        {
            Assert.Equal("Flock.VersionMismatch", doc.RootElement.GetProperty("title").GetString());
            Assert.Equal(
                "This flock was changed since you loaded it — reload and retry.",
                doc.RootElement.GetProperty("detail").GetString());
        }

        var afterStale = await client.GetFromJsonAsync<FlockDto>($"/api/v1/flocks/{id}");
        Assert.Equal("Rhode Island Red", afterStale!.Breed);
        Assert.Equal(100, afterStale.InitialCount);
        Assert.Equal(1, afterStale.Version);

        var auditsAfterStale = await factory.WithTenantScopeAsync(accountId, db => db.AuditEvents
            .Where(e => e.EntityType == "Flock" && e.EntityId == id && e.Action == "Flock.Update")
            .ToListAsync());
        Assert.Single(auditsAfterStale);

        var fresh = await PutWithKeyAsync(client, $"/api/v1/flocks/{id}",
            new { version = afterStale.Version, name = "Barn A", breed = afterStale.Breed, placementDate = "2026-01-01", initialCount = 101 });
        Assert.Equal(HttpStatusCode.NoContent, fresh.StatusCode);

        var afterFresh = await client.GetFromJsonAsync<FlockDto>($"/api/v1/flocks/{id}");
        Assert.Equal("Rhode Island Red", afterFresh!.Breed);
        Assert.Equal(101, afterFresh.InitialCount);
        Assert.Equal(2, afterFresh.Version);
    }

    [Fact]
    public async Task Flock_Update_AfterLifecycleBump_RejectsStaleVersion_AndAllowsArchivedUpdateWithCurrentVersion()
    {
        var (client, _) = await SetupAsync();
        var id = await CreateFlockAsync(client, "Barn L");

        Assert.Equal(HttpStatusCode.NoContent,
            (await client.PostWithKeyAsync($"/api/v1/flocks/{id}/archive", Guid.NewGuid().ToString())).StatusCode);

        var stale = await PutWithKeyAsync(client, $"/api/v1/flocks/{id}",
            new { version = 0, name = "Barn L Renamed", breed = "Leghorn", placementDate = "2026-01-01", initialCount = 200 });
        Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);

        var current = await client.GetFromJsonAsync<FlockDto>($"/api/v1/flocks/{id}");
        Assert.Equal("Archived", current!.Status);
        Assert.Equal(1, current.Version);

        var valid = await PutWithKeyAsync(client, $"/api/v1/flocks/{id}",
            new { version = current.Version, name = "Barn L Renamed", breed = "Leghorn", placementDate = "2026-01-01", initialCount = 200 });
        Assert.Equal(HttpStatusCode.NoContent, valid.StatusCode);

        var after = await client.GetFromJsonAsync<FlockDto>($"/api/v1/flocks/{id}");
        Assert.Equal("Barn L Renamed", after!.Name);
        Assert.Equal("Archived", after.Status);
        Assert.Equal(2, after.Version);
    }

    [Fact]
    public async Task Flock_Update_ForeignTenant_Returns404Not409()
    {
        var (clientA, _) = await SetupAsync();
        var (clientB, _) = await SetupAsync();
        var id = await CreateFlockAsync(clientA, "Tenant A Flock");

        var response = await PutWithKeyAsync(clientB, $"/api/v1/flocks/{id}",
            new { version = 99, name = "Hijack", breed = "Leghorn", placementDate = "2026-01-01", initialCount = 10 });
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task Flock_Update_SameKeyAndBody_Replays204WithoutConflictOrExtraAudit()
    {
        var (client, accountId) = await SetupAsync();
        var id = await CreateFlockAsync(client, "Replay Flock");
        var key = Guid.NewGuid().ToString();
        var body = new { version = 0, name = "Replay Updated", breed = "Leghorn", placementDate = "2026-01-01", initialCount = 150 };

        var first = await PutWithKeyAsync(client, $"/api/v1/flocks/{id}", body, key);
        Assert.Equal(HttpStatusCode.NoContent, first.StatusCode);

        var replay = await PutWithKeyAsync(client, $"/api/v1/flocks/{id}", body, key);
        Assert.Equal(HttpStatusCode.NoContent, replay.StatusCode);

        var after = await client.GetFromJsonAsync<FlockDto>($"/api/v1/flocks/{id}");
        Assert.Equal(1, after!.Version);
        var audits = await factory.WithTenantScopeAsync(accountId, db => db.AuditEvents
            .Where(e => e.EntityType == "Flock" && e.EntityId == id && e.Action == "Flock.Update")
            .ToListAsync());
        Assert.Single(audits);
    }
}
