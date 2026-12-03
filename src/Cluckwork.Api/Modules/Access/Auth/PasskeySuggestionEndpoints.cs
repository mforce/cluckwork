using System.Security.Claims;
using Cluckwork.Api.Configuration;
using Cluckwork.Api.Hosting;
using Cluckwork.Application.Common;
using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Domain.Modules.Farm.Contracts;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.Extensions.Options;

namespace Cluckwork.Api.Modules.Access.Auth;

// #1444 (record 1282 G10.1): one-time passkey suggestion eligibility and
// dismissal. Separate endpoints class beside AuthEndpoints (#849 amendment);
// sits under /api/v1/auth/passkeys on ResponseNotCacheable, so the write needs
// no Idempotency-Key and is idempotent by construction.
public static class PasskeySuggestionEndpoints
{
    public static RouteGroupBuilder MapPasskeySuggestionEndpoints(this RouteGroupBuilder group)
    {
        group.MapGet("/passkeys/suggestion", GetPasskeySuggestion)
            .RequireAuthorization()
            .WithName("GetPasskeySuggestion")
            .WithSummary("Whether to offer the one-time passkey suggestion after a password sign-in.");

        group.MapPost("/passkeys/suggestion", MarkPasskeySuggested)
            .RequireAuthorization()
            .WithMaxRequestBodyBytes(512)
            .WithName("MarkPasskeySuggested")
            .WithSummary("Record that the one-time passkey suggestion was shown.");

        return group;
    }

    private static async Task<IResult> GetPasskeySuggestion(
        HttpRequest http, IPasskeySuggestion suggestion, ICurrentUser currentUser, TenantContext tenant,
        ClaimsPrincipal user, IOptions<OwnerGraceOptions> ownerGrace, CancellationToken ct)
    {
        if (!currentUser.IsResolved || !tenant.IsResolved) return Results.Unauthorized();

        var ownerRequirementApplies = ownerGrace.Value.RequireForOwners && user.IsInRole(Roles.Owner);
        var suggest = await suggestion.ShouldSuggestAsync(
            tenant.AccountId, currentUser.UserId, http.Host.Host, ownerRequirementApplies, ct);
        return Results.Ok(new PasskeySuggestionResponse(suggest));
    }

    private static async Task<IResult> MarkPasskeySuggested(
        HttpRequest http, IPasskeySuggestion suggestion, ICurrentUser currentUser, TenantContext tenant,
        CancellationToken ct)
    {
        if (!currentUser.IsResolved || !tenant.IsResolved) return Results.Unauthorized();

        var result = await suggestion.MarkSuggestedAsync(tenant.AccountId, currentUser.UserId, http.Host.Host, ct);
        return result.IsSuccess ? Results.NoContent() : AuthEndpoints.StepUpRouteProblem(result.Error);
    }
}

public sealed record PasskeySuggestionResponse(bool Suggest);
