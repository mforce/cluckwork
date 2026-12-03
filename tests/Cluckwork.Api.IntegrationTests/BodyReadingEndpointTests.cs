using System.IO.Pipelines;
using System.Reflection;
using Cluckwork.Api.Hosting;
using Cluckwork.Api.IntegrationTests.Infrastructure;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;

namespace Cluckwork.Api.IntegrationTests;

// #398 review rounds 7-8 — BindingFailureResponse.ConcernsRequestBody decides
// whether a 400 binding failure is reported under `body` or `query`, and it
// reads the ENDPOINT's contract to do it. An endpoint that declares a typed body
// parameter carries IAcceptsMetadata. An endpoint that reads the raw body
// ITSELF declares nothing, so it must be marked with ReadsRequestBodyAttribute —
// otherwise a body failure on it is reported as `errors.query`, on endpoints
// that have no query input at all. From #1277 a typed body no longer excuses a
// handler that also takes a body-capable parameter: it can read the raw body
// beside the typed one, so it needs the marker or a reviewed row too.
//
// That marker is applied by hand, and being forgotten is the DEFAULT failure:
// review caught two separate missing markers in consecutive rounds
// (PUT /accounts/logo + POST /client-errors, then POST /auth/refresh, which
// drains Request.Body to enforce its #309 cap). A third would have been found
// the same way — by a reviewer, or not at all.
//
// So the invariant is enforced from the running application's own endpoint
// table rather than trusted to a sweep: any handler that CAN reach the raw body
// must either declare a typed body, carry the marker, or be named below with a
// reason. A new endpoint taking HttpContext/HttpRequest/Stream/PipeReader or IHttpContextAccessor fails
// this test until someone decides which it is.
[Collection(IntegrationCollection.Name)]
public sealed class BodyReadingEndpointTests(CluckworkWebApplicationFactory factory)
{
    // Parameter types through which a handler can reach the request body. A
    // handler taking none of these cannot read it, so its binding failures are
    // genuinely about the declared parameters (query, route, headers).
    private static readonly Type[] BodyCapableParameters =
        [typeof(HttpContext), typeof(HttpRequest), typeof(HttpResponse), typeof(Stream), typeof(PipeReader), typeof(IHttpContextAccessor)];

    // Endpoints that take one of the types above but provably do NOT read the
    // body. Each needs a reason: the point is that leaving the marker off is a
    // decision someone made, not one nobody noticed.
    private static readonly Dictionary<string, string> ReviewedAsNotReadingTheBody = new()
    {
        ["GET /api/v1/account/logo"] =
            "GetLogo takes HttpContext to set Cache-Control/ETag on the RESPONSE and to " +
            "read If-None-Match; a GET carries no body to fail on.",
        ["GET /api/v1/account/banner"] =
            "GetBanner (#179) is the same shape as GetLogo, for the same reason: HttpContext " +
            "is for the response's Cache-Control/ETag and reading If-None-Match, never the body.",
        ["POST /api/v1/auth/logout"] =
            "Logout takes HttpRequest for the refresh COOKIE and the CSRF header only — " +
            "it never touches Request.Body (unlike /auth/refresh, which drains it).",
        ["GET /api/v1/oauth/authorize"] =
            "Authorize (#796) takes HttpContext to read the signed-in principal's claims and the " +
            "OpenIddict request that UseAuthentication already parsed from the query; a GET carries no body.",
        // #1277: HttpResponse reaches the request through HttpContext, so it is
        // body-capable. These take it only to write the response.
        ["POST /api/v1/auth/login"] =
            "Login binds LoginRequest and takes HttpResponse to set the refresh cookie; it never reads the raw body.",
        ["POST /api/v1/auth/login/second-factor"] =
            "LoginSecondFactor binds SecondFactorLoginRequest, takes HttpRequest for the host a passkey is bound to, and HttpResponse to set the refresh cookie and Retry-After.",
        // #1285: HttpRequest only for Request.Host.Host, the passkey's relying party.
        ["POST /api/v1/auth/login/passkey/options"] =
            "StartPasskeySignIn has no body and takes HttpRequest only for the host the ceremony is bound to.",
        ["POST /api/v1/auth/login/passkey"] =
            "PasskeyLogin binds PasskeyLoginRequest, takes HttpRequest for the host and HttpResponse to set the refresh cookie.",
        ["POST /api/v1/auth/login/second-factor/passkey-options"] =
            "StartSecondFactorPasskey binds SecondFactorPasskeyOptionsRequest and takes HttpRequest only for the host.",
        ["POST /api/v1/auth/change-password"] =
            "ChangePassword binds ChangeOwnPasswordRequest, takes HttpRequest for Host.Host when a passkey is sent, and HttpResponse to rotate the refresh cookie and set Retry-After.",
        ["POST /api/v1/auth/step-up"] =
            "StepUp binds StepUpRequest, takes HttpRequest for Host.Host when a passkey is sent, and HttpResponse to set Retry-After.",
        ["POST /api/v1/auth/step-up/passkey-options"] =
            "StartStepUpPasskey has no body and takes HttpRequest for Host.Host only, which the ceremony is bound to.",
        ["DELETE /api/v1/auth/two-factor"] =
            "TurnOffTwoFactor has no body and takes HttpResponse to rotate the refresh cookie.",
        ["POST /api/v1/auth/two-factor/confirm"] =
            "ConfirmTwoFactorEnrolment binds ConfirmEnrolmentRequest and takes HttpResponse to set the refresh cookie.",
        // #1284
        ["POST /api/v1/auth/passkeys"] =
            "RegisterPasskey binds RegisterPasskeyRequest, takes HttpRequest for Host.Host only and HttpResponse to set the refresh cookie after a first factor.",
        ["POST /api/v1/auth/passkeys/options"] =
            "StartPasskeyRegistration has no body and takes HttpRequest for Host.Host only, which the ceremony is bound to.",
        ["GET /api/v1/auth/passkeys"] =
            "ListPasskeys is a GET with no body and takes HttpRequest for Host.Host only, for the list's enabled flag.",
        ["DELETE /api/v1/auth/passkeys/{id}"] =
            "RemovePasskey has no body and takes HttpResponse to rotate the refresh cookie.",
        // #1444
        ["GET /api/v1/auth/passkeys/suggestion"] =
            "GetPasskeySuggestion is a GET with no body and takes HttpRequest for Host.Host only, to check Passkeys:Origins.",
        ["POST /api/v1/auth/passkeys/suggestion"] =
            "MarkPasskeySuggested has no body and takes HttpRequest for Host.Host only, to check Passkeys:Origins.",
        ["GET,HEAD /mcp"] =
            "The /mcp GET and HEAD answer 405 and take HttpResponse only to set the Allow header; a GET or HEAD carries no body.",
        [" /error"] =
            "The exception-handler re-execution target. It takes HttpContext to read "
            + "IExceptionHandlerFeature and shape the response, never to read the body — and it "
            + "must stay unmarked: ConcernsRequestBody deliberately reads the feature's ORIGINAL "
            + "endpoint here, so marking `/error` would classify every failure it handles as a "
            + "body failure regardless of what was actually requested.",
    };

    private sealed record Candidate(string Key, MethodInfo Handler, EndpointMetadataCollection Metadata);

    private List<Candidate> BodyCapableEndpoints()
    {
        var endpoints = factory.Services.GetRequiredService<EndpointDataSource>().Endpoints;
        var candidates = new List<Candidate>();

        foreach (var endpoint in endpoints.OfType<RouteEndpoint>())
        {
            // Minimal-API route handlers carry their MethodInfo in metadata.
            // Anything without one is not a handler this repo authored (health
            // checks, the SPA fallback), and has no parameters to inspect.
            var handler = endpoint.Metadata.GetMetadata<MethodInfo>();
            if (handler is null) continue;

            if (!handler.GetParameters().Any(p => BodyCapableParameters.Contains(p.ParameterType)))
                continue;

            var methods = endpoint.Metadata.GetMetadata<HttpMethodMetadata>()?.HttpMethods ?? [];
            candidates.Add(new Candidate(
                $"{string.Join(",", methods)} {endpoint.RoutePattern.RawText}",
                handler,
                endpoint.Metadata));
        }

        return candidates;
    }

    [Fact]
    public void Every_endpoint_that_can_read_the_body_is_classified()
    {
        var candidates = BodyCapableEndpoints();

        // Guard the guard: if metadata ever stops carrying MethodInfo, or the
        // endpoint table is empty because the host changed shape, this test
        // would pass by inspecting nothing at all.
        Assert.NotEmpty(candidates);

        var unclassified = candidates
            // A declared body type does not excuse a raw body-capable parameter:
            // the handler can still read the body by hand beside it.
            .Where(c => c.Metadata.GetMetadata<ReadsRequestBodyAttribute>() is null
                && !ReviewedAsNotReadingTheBody.ContainsKey(c.Key))
            .Select(c => $"{c.Key} → {c.Handler.DeclaringType?.Name}.{c.Handler.Name}")
            .ToList();

        Assert.True(unclassified.Count == 0,
            "These endpoints can reach the raw request body but say nothing about it, so a 400 "
            + "body failure on them would be reported as `errors.query`. Add "
            + "`.WithMetadata(new ReadsRequestBodyAttribute())` if the handler reads the body, or "
            + "add it to ReviewedAsNotReadingTheBody with a reason if it does not:\n  "
            + string.Join("\n  ", unclassified));
    }

    [Fact]
    public void The_reviewed_exemptions_all_still_exist()
    {
        // A renamed or deleted route would leave its exemption behind, silently
        // ready to excuse a DIFFERENT endpoint that later takes the same key.
        var keys = BodyCapableEndpoints().Select(c => c.Key).ToHashSet();
        var stale = ReviewedAsNotReadingTheBody.Keys.Where(k => !keys.Contains(k)).ToList();

        Assert.True(stale.Count == 0,
            "These exemptions no longer match a body-capable endpoint — the route was renamed or "
            + "removed. Delete them:\n  " + string.Join("\n  ", stale));
    }
}
