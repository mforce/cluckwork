using Cluckwork.Api.Hosting;
using Cluckwork.Api.Validation;
using Cluckwork.Application.Common;
using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Domain.Common;
using Cluckwork.Infrastructure.Persistence;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace Cluckwork.Api.Modules.Access.Me;

// #45 — the user-scoped counterpart to the farm-scoped /account group. Identity
// comes from the JWT (sub), not the body. Mounted on the DEFAULT auth policy so
// every role, ReadOnly included, can read their identity and set their language.
public static class MeEndpoints
{
    public static RouteGroupBuilder MapMeEndpoints(this RouteGroupBuilder group)
    {
        group.MapGet("/", GetMe)
            .WithName("GetMe")
            .WithSummary("The signed-in user's identity and UI-language preference.");

        // #45 — self-service, EVERY role incl. ReadOnly. No named write policy:
        // a UI-language preference is personal, not a farm-scoped admin action.
        group.MapPut("/language", SetLanguage)
            .WithName("SetOwnLanguage")
            .WithSummary("Set or clear your UI-language preference.");

        // #444 — same shape and reasoning as /language: personal, every role.
        group.MapPut("/stepper-unit", SetStepperUnit)
            .WithName("SetOwnStepperUnit")
            .WithSummary("Set or clear your Daily Entry stepper pack-unit override.");

        // #799 — your own connected apps, every role: whoever can approve an app can
        // see and disconnect it.
        group.MapGet("/connected-apps", ListConnectedApps)
            .WithName("ListOwnConnectedApps")
            .WithSummary("The apps you have allowed to act as you.");

        group.MapDelete("/connected-apps", DisconnectApp)
            // Binds no body; caps what IdempotencyMiddleware buffers to hash it.
            .WithMaxRequestBodyBytes(512)
            .WithName("DisconnectOwnApp")
            .WithSummary("Disconnect one of your apps. It is refused from its next request.");

        return group;
    }

    private static async Task<IResult> GetMe(
        IUserProfileContract profiles, ICurrentUser currentUser, TenantContext tenant,
        CancellationToken ct)
    {
        if (!currentUser.IsResolved || !tenant.IsResolved) return Results.Unauthorized();
        var profile = await profiles.GetUserAsync(tenant.AccountId, currentUser.UserId, ct);
        return profile is null
            ? Results.NotFound()
            : Results.Ok(new MeResponse(
                profile.Id, profile.Email, profile.DisplayName, profile.Role, profile.Language,
                profile.PreferredStepperUnit?.ToString()));
    }

    private static async Task<IResult> SetLanguage(
        SetLanguageRequest request, IUserProfileContract profiles,
        IValidator<SetLanguageCommand> validator, ICurrentUser currentUser,
        TenantContext tenant, CancellationToken ct)
    {
        if (!currentUser.IsResolved || !tenant.IsResolved) return Results.Unauthorized();

        // Canonical form: trim + lowercase. null stays null (clears); "  " collapses
        // to "" and is rejected as invalid below, never treated as null.
        var language = request.Language?.Trim().ToLowerInvariant();
        var command = new SetLanguageCommand(language);
        var validation = await validator.ValidateAsync(command, ct);
        if (!validation.IsValid)
            return ValidationResponse.Problem(validation); // carries Me.Language.Format

        var result = await profiles.SetLanguageAsync(command, tenant.AccountId, currentUser.UserId, ct);
        return result.IsSuccess ? Results.NoContent() : MapFailure(result.Error);
    }

    // #444 — same shape as SetLanguage above: identity from the token, not the
    // body; a defined-name check in the validator; the "does this unit still
    // exist and is it active" check inside the handler (needs a repository read,
    // unlike SetLanguage's plain format check).
    private static async Task<IResult> SetStepperUnit(
        SetStepperUnitRequest request, IUserProfileContract profiles,
        IValidator<SetStepperUnitCommand> validator, ICurrentUser currentUser,
        TenantContext tenant, CancellationToken ct)
    {
        if (!currentUser.IsResolved || !tenant.IsResolved) return Results.Unauthorized();

        var command = new SetStepperUnitCommand(request.Unit?.Trim());
        var validation = await validator.ValidateAsync(command, ct);
        if (!validation.IsValid)
            return ValidationResponse.Problem(validation); // carries Me.StepperUnit.Format

        var result = await profiles.SetStepperUnitAsync(command, tenant.AccountId, currentUser.UserId, ct);
        return result.IsSuccess ? Results.NoContent() : MapFailure(result.Error);
    }

    private static async Task<IResult> ListConnectedApps(
        IConnectedAppsContract apps, ICurrentUser currentUser, CancellationToken ct) =>
        currentUser.IsResolved
            ? Results.Ok(await apps.ListConnectedAppsAsync(currentUser.UserId, ct))
            : Results.Unauthorized();

    private static async Task<IResult> DisconnectApp(
        [FromQuery] string clientId, IConnectedAppsContract apps, ICurrentUser currentUser, TenantContext tenant, CancellationToken ct)
    {
        if (!currentUser.IsResolved || !tenant.IsResolved) return Results.Unauthorized();
        var result = await apps.DisconnectAppAsync(tenant.AccountId, currentUser.UserId, clientId, ct);
        return result.IsSuccess ? Results.NoContent() : MapFailure(result.Error);
    }

    private static IResult MapFailure(Error error) =>
        error.Code.EndsWith(".NotFound", StringComparison.Ordinal)
            ? Results.NotFound()
            : Results.Problem(error.Description, statusCode: 422, title: error.Code);
}

// Field order is part of the contract the SPA (#182) parses. `Name` is DisplayName
// so the SPA needn't decode the JWT for it; role is echoed (JWT stays authoritative).
public sealed record MeResponse(
    Guid Id, string Email, string? Name, string Role, string? Language, string? PreferredStepperUnit);

public sealed record SetLanguageRequest
{
    // `required` so an ABSENT property is a 400 (malformed body): PUT sets one
    // absolute preference, so the field must be present. An explicit null clears
    // it; a missing field is a client bug, not a clear.
    public required string? Language { get; init; }
}

public sealed record SetStepperUnitRequest
{
    // Same `required` reasoning as SetLanguageRequest.Language.
    public required string? Unit { get; init; }
}
