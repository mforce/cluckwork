using Cluckwork.Api.Hosting;
using Cluckwork.Api.RateLimiting;
using Cluckwork.Application.Common;
using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Infrastructure.Persistence;

namespace Cluckwork.Api.Modules.Access.Auth;

// #1443 (record 1282 "What a caller sees", decision 9): starts a StepUp
// passkey ceremony for step-up and change-password. Separate endpoints class
// beside AuthEndpoints (#849 amendment).
public static class StepUpPasskeyEndpoints
{
    public static RouteGroupBuilder MapStepUpPasskeyEndpoints(this RouteGroupBuilder group)
    {
        group.MapPost("/step-up/passkey-options", StartStepUpPasskey)
            .RequireAuthorization()
            .RequireRateLimiting(RateLimitingOptions.LoginPolicyName)
            .WithMaxRequestBodyBytes(512)
            .WithName("StartStepUpPasskey")
            .WithSummary("Start a passkey ceremony for step-up or change-password, bound to the signed-in user.");

        return group;
    }

    private static async Task<IResult> StartStepUpPasskey(
        HttpRequest http, IStepUpCeremonies ceremonies, ICurrentUser currentUser, TenantContext tenant, CancellationToken ct)
    {
        if (!currentUser.IsResolved || !tenant.IsResolved) return Results.Unauthorized();

        var result = await ceremonies.StartStepUpPasskeyAsync(tenant.AccountId, currentUser.UserId, http.Host.Host, ct);
        return result.IsSuccess
            ? Results.Ok(AuthEndpoints.OptionsResponse(result.Value))
            : AuthEndpoints.StepUpRouteProblem(result.Error);
    }
}
