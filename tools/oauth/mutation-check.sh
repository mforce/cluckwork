#!/usr/bin/env bash
#
# tools/oauth/mutation-check.sh — proves each #795 to #799, #806 to #808, #810, #1148, #1294, #1311, #1313 and #1326 OAuth and MCP claim has a
# test that fails when the claim breaks.
#
# Baseline green, then per mutant: apply one exact-string edit (it must match once),
# rebuild, run the ONE named test with a TRX logger, and classify from the TRX, never
# from the exit code. A failing Docker container, an aborted test host or a test that
# never ran also exit nonzero; counting those as kills would credit a test with
# catching a mutant it never saw. The verdicts:
#
#   killed        the named test failed and its message carries the declared text
#   held          a "hold" mutant's test still passed
#   SURVIVED      a "kill" mutant's test passed
#   WRONG         the named test failed an assertion, but not the declared one
#   INCONCLUSIVE  no TRX, the test did not run, the run aborted, the mutant did not
#                 apply or compile, or the test died on an exception, not an assertion
#
# Anything but killed or held fails the run. Every file is restored after each mutant,
# and a final run must be green again.
#
# Usage:  sg docker -c 'bash tools/oauth/mutation-check.sh'   (Testcontainers needs Docker)

set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

IDENTITY=src/Cluckwork.Api/Hosting/CluckworkIdentityServiceCollectionExtensions.cs
TELEMETRY=src/Cluckwork.Api/Hosting/CluckworkTelemetryServiceCollectionExtensions.cs
SERVER=src/Cluckwork.Infrastructure/Modules/Access/OAuth/OAuthServerRegistration.cs
ENDPOINT=src/Cluckwork.Api/Modules/Access/OAuth/OAuthEndpoints.cs
CONSENT_SELECTION=src/Cluckwork.Api/Modules/Access/OAuth/ConsentSelection.cs
REGISTRATION=src/Cluckwork.Infrastructure/OAuth/ClientMetadata.cs
FETCHER=src/Cluckwork.Infrastructure/OAuth/ClientMetadataFetcher.cs
DOCUMENTS=src/Cluckwork.Infrastructure/OAuth/ClientMetadataDocuments.cs
IDEMPOTENCY=src/Cluckwork.Api/Middleware/IdempotencyMiddleware.cs
LIMITS=src/Cluckwork.Api/Hosting/CluckworkRateLimitingServiceCollectionExtensions.cs
PURGE=src/Cluckwork.Infrastructure/Modules/Access/OAuth/OAuthPurge.cs
SWEEP=src/Cluckwork.Infrastructure/Jobs/OAuthPurgeSweep.cs
WORKER=src/Cluckwork.Infrastructure/Jobs/DurableJobWorker.cs
STAMP_MIGRATION=src/Cluckwork.Infrastructure/Persistence/Migrations/20261008055839_AddOAuthApplicationCreatedAt.cs
STAMP_CONFIG=src/Cluckwork.Infrastructure/Modules/Access/OAuth/OAuthApplicationConfiguration.cs
VERIFIER=src/Cluckwork.Infrastructure/Modules/Access/Identity/CredentialEpochVerifier.cs
EPOCH=src/Cluckwork.Api/Middleware/CredentialEpochMiddleware.cs
MUST_CHANGE=src/Cluckwork.Api/Middleware/MustChangePasswordMiddleware.cs
CONNECTED=src/Cluckwork.Infrastructure/Modules/Access/OAuth/ConnectedApps.cs
PROVIDER=src/Cluckwork.Infrastructure/Modules/Access/Identity/UserSessionControl.cs
ME=src/Cluckwork.Api/Modules/Access/Me/MeEndpoints.cs
ENDPOINT_GROUPS=src/Cluckwork.Api/Endpoints/CluckworkEndpointGroups.cs
ACCOUNT=src/Cluckwork.Domain/Modules/Farm/Accounts/Account.cs
ACCOUNT_ENDPOINTS=src/Cluckwork.Api/Modules/Farm/Accounts/AccountEndpoints.cs
SWITCH_HANDLER=src/Cluckwork.Application/Modules/Farm/Accounts/SetConnectedApps/SetConnectedAppsHandler.cs
SWITCH_MIGRATION=src/Cluckwork.Infrastructure/Persistence/Migrations/20261009193717_AddAccountAllowConnectedApps.cs
MCP=src/Cluckwork.Api/Hosting/CluckworkMcp.cs
FORBIDDEN=src/Cluckwork.Api/Middleware/ForbiddenProblemResultHandler.cs
POLICIES=src/Cluckwork.Api/AuthPolicies.cs
TOOL_SURFACE=tests/Cluckwork.Api.IntegrationTests/Mcp/McpToolSurface.cs
FLOCK_TOOLS=src/Cluckwork.Api/Mcp/FlockTools.cs
STOCK_TOOLS=src/Cluckwork.Api/Mcp/StockTools.cs
PAGE=src/Cluckwork.Api/Mcp/McpPage.cs
FLOCK_ENDPOINTS=src/Cluckwork.Api/Modules/FlockManagement/Flocks/FlockEndpoints.cs
STOCK_ENDPOINTS=src/Cluckwork.Api/Modules/EggOperations/Stock/StockEndpoints.cs
FLOCK_SCOPE=src/Cluckwork.Infrastructure/Persistence/FlockScope.cs
MOVEMENT_REPO=src/Cluckwork.Infrastructure/Modules/EggOperations/Repositories/EggInventoryMovementRepository.cs
FLOCK_REPO=src/Cluckwork.Infrastructure/Modules/FlockManagement/Repositories/FlockRepository.cs
FLOCK_LOOKUP=src/Cluckwork.Application/Modules/FlockManagement/Flocks/FlockLookup.cs
DB_CONTEXT=src/Cluckwork.Infrastructure/Persistence/AppDbContext.cs
TEXT_WALK=tests/Cluckwork.Api.IntegrationTests/Mcp/McpToolSurfaceTests.cs
COMMERCE_TOOLS=src/Cluckwork.Api/Mcp/CommerceTools.cs
PAYMENT_REPO=src/Cluckwork.Infrastructure/Modules/Commerce/Repositories/PaymentRepository.cs
PARITY=tests/Cluckwork.Api.IntegrationTests/Mcp/McpRouteParityTests.cs
DAILY_TOOLS=src/Cluckwork.Api/Mcp/DailyEntryTools.cs
INVENTORY_TOOLS=src/Cluckwork.Api/Mcp/InventoryTools.cs
EXPENSE_TOOLS=src/Cluckwork.Api/Mcp/ExpenseTools.cs
MCP_WRITE=src/Cluckwork.Api/Mcp/McpWrite.cs
MCP_NAMES=src/Cluckwork.Api/Mcp/McpNames.cs
MCP_MONEY=src/Cluckwork.Api/Mcp/McpMoney.cs
FEED_HANDLER=src/Cluckwork.Application/Modules/GeneralInventory/Inventory/RecordFeedUsage/RecordFeedUsageHandler.cs
TESTS=tests/Cluckwork.Api.IntegrationTests
TEST_NS=Cluckwork.Api.IntegrationTests
SUITE='FullyQualifiedName~OAuth|FullyQualifiedName~ClientMetadata|FullyQualifiedName~Cluckwork.Api.IntegrationTests.Mcp.'
SUITE_MIN=584

# name # expect # file # find # replace # test # declared failure text
# ('#' because C# anchors contain '|'; '\n' in a find or replace is a newline)
MUTANTS=$(cat <<'EOF'
production-issuer-optional#kill#IDENTITY#        if (environment.IsProduction()) return EnsureOAuthIssuer(issuer);\n##OAuthServerProductionTests.Production_WithoutAnHttpsIssuer_RefusesToStart#No exception was thrown
production-http-issuer#kill#IDENTITY# && uri.Scheme == Uri.UriSchemeHttps##OAuthServerProductionTests.Production_WithoutAnHttpsIssuer_RefusesToStart#No exception was thrown
production-issuer-query#kill#IDENTITY#\n            && uri.Query.Length == 0 && uri.Fragment.Length == 0##OAuthServerProductionTests.Production_WithoutAnHttpsIssuer_RefusesToStart#No exception was thrown
scope-permissions-enforced#kill#SERVER#                    .IgnoreScopePermissions()\n##OAuthServerProductionTests.Production_ServesTheConnectFlow#Expected: OK
reconnect-without-password#kill#ENDPOINT#        if (stepUpToken is null)\n            return Results.Json(new ConsentRequest(\n                request.ClientId!,\n                await applications.GetDisplayNameAsync(application, ct),\n                ClientMetadata.VerifiedDomain(request.ClientId),\n                new Uri(ValidatedRedirectUri(context)).Host,\n                requestedScopes,\n                [.. requestedScopes.Where(allowed.Contains)],\n                [.. requestedScopes.Where(usable.Contains)],\n                AlreadyApproved: requestedCovered,\n                AssignedFlocks: flockScope.IsUnrestricted ? null\n                    : [.. (await access.ListFlockAssignmentsAsync(currentUser.UserId, ct))\n                        .Select(assignment => assignment.FlockName).OfType<string>()]));\n\n        var proof = await access.ConsumeStepUpGrantAsync(tenant.AccountId, currentUser.UserId, stepUpToken, ct);\n        if (proof.IsFailure)\n            return Results.Problem(proof.Error.Description,\n                statusCode: StatusCodes.Status403Forbidden, title: proof.Error.Code);\n#        if (!requestedCovered)\n        {\n            if (stepUpToken is null)\n                return Results.Json(new ConsentRequest(request.ClientId!, null, null, "", requestedScopes, [], [], false, null));\n            var proof = await access.ConsumeStepUpGrantAsync(tenant.AccountId, currentUser.UserId, stepUpToken, ct);\n            if (proof.IsFailure)\n                return Results.Problem(proof.Error.Description,\n                    statusCode: StatusCodes.Status403Forbidden, title: proof.Error.Code);\n        }\n#OAuthConsentTests.ApprovedApp_StillRequiresProof#a session bearer alone minted a code
reconnect-grant-unspent#kill#ENDPOINT#        var proof = await access.ConsumeStepUpGrantAsync(#        var proof = reusable is not null ? Cluckwork.Domain.Common.Result.Success() : await access.ConsumeStepUpGrantAsync(#OAuthConsentTests.Reconnect_SpendsTheGrant#Expected: Forbidden
redirect-host-unvalidated#kill#ENDPOINT#new Uri(ValidatedRedirectUri(context)).Host#new Uri(request.RedirectUri!).Host#OAuthConsentTests.OmittedRedirectUri_UsesTheRegisteredOne#Expected: OK
session-lifetime-unchecked#kill#IDENTITY#                    ValidateLifetime = true,#                    ValidateLifetime = false,#OAuthConsentTests.ExpiredSession_IsUnauthorized_NotARedirect#Expected: Unauthorized
grant-unchecked#kill#ENDPOINT#        if (proof.IsFailure)#        if (proof.IsFailure && stepUpToken.Length < 0)#OAuthConsentTests.Approval_WithoutAValidGrant_IsRefused#Expected: Forbidden
ad-hoc-authorization#kill#ENDPOINT#                identity, subject, applicationId, AuthorizationTypes.Permanent, grantedScopes, token);#                identity, subject, applicationId, AuthorizationTypes.AdHoc, grantedScopes, token);#OAuthConsentTests.ApprovedApp_StillRequiresProof#an approval holding every requested scope was not reported
wider-request-skipped#kill#ENDPOINT#            requestedCovered |= requestedScopes.All(authorizationScopes.Contains);#            requestedCovered |= true;#OAuthConsentTests.MoreScopes_AsksAgain_NamingWhatIsAlreadyAllowed#a wider request skipped the permissions
any-users-approval#kill#ENDPOINT#            subject, applicationId, Statuses.Valid, AuthorizationTypes.Permanent, scopes: null, ct))#            null, applicationId, Statuses.Valid, AuthorizationTypes.Permanent, scopes: null, ct))#OAuthConsentTests.AnotherUsersApproval_DoesNotSkip#another user's approval skipped the permissions
revoked-approval-skips#kill#ENDPOINT#            subject, applicationId, Statuses.Valid, AuthorizationTypes.Permanent, scopes: null, ct))#            subject, applicationId, null, AuthorizationTypes.Permanent, scopes: null, ct))#OAuthConsentTests.DisconnectedApproval_DoesNotSkip#a revoked approval skipped the permissions
cancel-ignored#kill#ENDPOINT#        if (consent == "deny")#        if (consent == "never")#OAuthConsentTests.Cancel_SendsAccessDeniedToTheClient_AndRecordsNothing#cancel did not send the user back
expired-bearer-redirected#kill#ENDPOINT#                return Results.Unauthorized();#                return Results.Redirect("/connect");#OAuthConsentTests.ExpiredSession_IsUnauthorized_NotARedirect#Expected: Unauthorized
preview-leaks-request#kill#ENDPOINT#                return Results.Json(new\n                {\n                    clientName = #                return Results.Json(new\n                {\n                    clientId,\n                    clientName = #OAuthConsentTests.Preview_WithoutASession_NamesTheAppOnly#Collections differ
scoped-worker-unrestricted#kill#ENDPOINT#AssignedFlocks: flockScope.IsUnrestricted ? null#AssignedFlocks: flockScope.IsResolved ? null#OAuthConsentTests.Payload_NamesTheAssignedFlocks_OfAScopedWorker#a flock-scoped worker was told every flock
unassigned-worker-scoped#kill#ENDPOINT#AssignedFlocks: flockScope.IsUnrestricted ? null#AssignedFlocks: !flockScope.IsResolved ? null#OAuthConsentTests.Payload_SaysEveryFlock_ForAnUnassignedWorker#Expected: Null
navigation-refused#kill#ENDPOINT#            return Results.Redirect("/connect" + context.Request.QueryString);#            return Results.Unauthorized();#OAuthServerTests.AuthorizationRequest_WithoutASignedInUser_GoesToTheConsentRoute#Unauthorized
widest-default-scope#kill#ENDPOINT#asked : [OAuthScopes.ReadFarm];#asked : [.. OAuthScopes.All];#OAuthConsentTests.NoScope_AsksForReadOnly#Collections differ
redirect-not-json#kill#SERVER#if (context.RedirectUri is null || !HasBearer(request))#if (context.RedirectUri is null || HasBearer(request))#OAuthConsentTests.Approval_ReturnsTheClientRedirect_AsJson#Expected: OK
error-keeps-400#kill#SERVER#                        response.StatusCode = StatusCodes.Status200OK;\n##OAuthConsentTests.Cancel_SendsAccessDeniedToTheClient_AndRecordsNothing#Expected: OK
form-post-allowed#kill#SERVER#                    options.ResponseModes.Remove(ResponseModes.FormPost);\n##OAuthConsentTests.ResponseModeOtherThanQuery_IsRefused#Expected: BadRequest
fragment-allowed#kill#SERVER#                    options.ResponseModes.Remove(ResponseModes.Fragment);\n##OAuthConsentTests.ResponseModeOtherThanQuery_IsRefused#Expected: BadRequest
discovery-follows-host#kill#SERVER#new Uri(publicBase, context.BaseUri!.MakeRelativeUri(context.AuthorizationEndpoint!));\n                        context.TokenEndpoint = new Uri(publicBase, #new Uri(context.BaseUri!, context.BaseUri!.MakeRelativeUri(context.AuthorizationEndpoint!));\n                        context.TokenEndpoint = new Uri(context.BaseUri!, #OAuthConsentTests.Discovery_NamesEndpointsUnderTheIssuer#Strings differ
pkce-optional#kill#SERVER#                    .RequireProofKeyForCodeExchange()\n##OAuthServerTests.AuthorizationRequestWithoutPkce_IsRefused#Expected: BadRequest
plain-pkce-allowed#kill#SERVER#                    options.CodeChallengeMethods.Remove(CodeChallengeMethods.Plain);\n##OAuthServerTests.PlainCodeChallenge_IsRefused#Expected: BadRequest
self-contained-tokens#kill#SERVER#                    .UseReferenceAccessTokens()\n##OAuthServerTests.AuthorizationCodeWithPkce_IssuesAReferenceTokenTheResourceSideAccepts#the access token has no ReferenceId
default-token-lifetime#kill#SERVER#                    .SetAccessTokenLifetime(null)\n##OAuthServerTests.AuthorizationCodeWithPkce_IssuesAReferenceTokenTheResourceSideAccepts#the access token carries expires_in
per-process-token-keys#kill#SERVER#                    .AddEphemeralSigningKey()\n                    .UseDataProtection();#                    .AddEphemeralSigningKey();#OAuthServerTests.CodeAndToken_CrossReplicas_ThroughTheSharedKeyRing#the second replica refused the first replica's code
openid-granted#kill#SERVER#                    options.Scopes.Remove(Scopes.OpenId);\n##OAuthServerTests.OpenIdScope_IsRefused#Expected: BadRequest
verifier-logged#kill#TELEMETRY#                    .Filter.ByExcluding(OpenIddictBelowWarning),#                    ,#OAuthServerTests.ProtocolSecrets_NeverReachTheLog#protocol secrets reached the log
parent-override-only#kill#TELEMETRY#                    .Filter.ByExcluding(OpenIddictBelowWarning),#                    .MinimumLevel.Override("OpenIddict", LogEventLevel.Warning),#OAuthServerTests.ProtocolSecrets_NeverReachTheLog#protocol secrets reached the log
oauth-on-default-scheme#kill#IDENTITY#                        OAuthEndpoints.AcceptsOAuthTokens(context.GetEndpoint())\n#                        OAuthEndpoints.AcceptsOAuthTokens(context.GetEndpoint()) || context.Request.Headers.Authorization.ToString().Count(ch => ch == '.') != 2\n#OAuthServerTests.OAuthToken_IsRejectedByBusinessEndpoints_AtAuthentication#Expected: Unauthorized
jwt-by-token-shape#kill#IDENTITY#                        OAuthEndpoints.AcceptsOAuthTokens(context.GetEndpoint())\n#                        OAuthEndpoints.AcceptsOAuthTokens(context.GetEndpoint()) && context.Request.Headers.Authorization.ToString().Count(ch => ch == '.') != 2\n#OAuthFailClosedTests.SessionJwt_IsRefused_WhereOAuthTokensAreAccepted#Expected: Unauthorized
authenticate-at-authorization#kill#ENDPOINT#            .WithMetadata(new AcceptsOAuthTokensMarker())\n            .RequireRateLimiting(RateLimitingOptions.OAuthApiPolicyName)\n            .RequireAuthorization(policy => policy.AddRequirements(#            .RequireRateLimiting(RateLimitingOptions.OAuthApiPolicyName)\n            .RequireAuthorization(policy => policy.AddAuthenticationSchemes("OpenIddict.Validation.AspNetCore").AddRequirements(#OAuthFailClosedTests.DisabledUser_IsRefused_OnTheNextRequest#Expected: Unauthorized
authenticate-at-authorization-flocks#kill#ENDPOINT#            .WithMetadata(new AcceptsOAuthTokensMarker())\n            .RequireRateLimiting(RateLimitingOptions.OAuthApiPolicyName)\n            .RequireAuthorization(policy => policy.AddRequirements(#            .RequireRateLimiting(RateLimitingOptions.OAuthApiPolicyName)\n            .RequireAuthorization(policy => policy.AddAuthenticationSchemes("OpenIddict.Validation.AspNetCore").AddRequirements(#OAuthFailClosedTests.Worker_IsFlockScoped#the worker's OAuth caller is unrestricted
role-claim-dropped#kill#ENDPOINT#"credential_epoch", Claims.Role, #"credential_epoch", #OAuthFailClosedTests.OAuthToken_CarriesTheSessionPrincipal_ThroughTheWholeChain#Collections differ
disabled-unchecked#kill#VERIFIER#        if (credentialState.DisabledAt is not null)\n            return CredentialVerdict.Disabled;\n##OAuthFailClosedTests.DisabledUser_IsRefused_OnTheNextRequest#Expected: Unauthorized
suspended-unchecked#kill#VERIFIER#        if (credentialState.AccountIsActive != true)\n            return CredentialVerdict.FarmSuspended;\n##OAuthFailClosedTests.SuspendedFarm_IsRefused_OnTheNextRequest#Expected: Unauthorized
epoch-exempts-oauth#kill#EPOCH#            && !IsLogoutPath(context.Request.Path))#            && !IsLogoutPath(context.Request.Path) && context.User.FindFirst("oi_au_id") is null)#OAuthFailClosedTests.SupersededToken_IsRevoked_OnItsNextRequest#Expected: Unauthorized
epoch-exempts-oauth-suspended#kill#EPOCH#            && !IsLogoutPath(context.Request.Path))#            && !IsLogoutPath(context.Request.Path) && context.User.FindFirst("oi_au_id") is null)#OAuthFailClosedTests.SuspendedFarm_IsRefused_OnTheNextRequest#Expected: Unauthorized
must-change-may-authorize#kill#MUST_CHANGE#        "/api/v1/auth/logout",\n#        "/api/v1/auth/logout",\n        "/api/v1/oauth/authorize",\n#OAuthFailClosedTests.MustChangePassword_BlocksIssuance#Expected: Forbidden
scope-gate-removed#kill#ENDPOINT#\n            .RequireAuthorization(policy => policy.AddRequirements(new OAuthScopeRequirement(scopes)));#;#OAuthFailClosedTests.ScopeAndRole_AreBothRequired#Expected: Forbidden
authorization-unchecked#kill#SERVER#                validation.EnableAuthorizationEntryValidation();\n##OAuthFailClosedTests.Disconnect_RefusesTheAccessToken_OnTheNextRequest#Expected: Unauthorized
unbound-token-trusted#kill#SERVER#                        if (string.IsNullOrEmpty(context.AuthorizationId))\n                            context.Reject(Errors.InvalidToken, "The token is not bound to an authorization.");\n##OAuthFailClosedTests.TokenWithoutAnAuthorization_IsRefused#Expected: Unauthorized
refresh-grant-allowed#kill#SERVER#                    .AllowAuthorizationCodeFlow()#                    .AllowAuthorizationCodeFlow().AllowRefreshTokenFlow()#OAuthFailClosedTests.Disconnect_LeavesNoWayToANewToken#unsupported_grant_type
query-string-token#kill#SERVER#                    .DisableAccessTokenExtractionFromBodyForm()\n                    .DisableAccessTokenExtractionFromQueryString();#                    .DisableAccessTokenExtractionFromBodyForm();#OAuthFailClosedTests.TokenInTheQueryString_IsIgnored#Expected: Unauthorized
api-limit-removed#kill#ENDPOINT#            .RequireRateLimiting(RateLimitingOptions.OAuthApiPolicyName)\n##OAuthFailClosedTests.OAuthApiCalls_AreRateLimited_PerToken#Collections differ
api-limit-per-ip#kill#LIMITS#,\n                    RateLimitKey.ForBearer)#)#OAuthFailClosedTests.OAuthApiCalls_AreRateLimited_PerToken#Expected: OK
token-limit-removed#kill#ENDPOINT#            .RequireRateLimiting(RateLimitingOptions.OAuthTokenPolicyName)\n##OAuthFailClosedTests.TokenEndpoint_IsRateLimited#Expected: TooManyRequests
authorize-limit-removed#kill#ENDPOINT#            .RequireRateLimiting(RateLimitingOptions.OAuthAuthorizePolicyName)\n##OAuthFailClosedTests.AuthorizeEndpoint_IsRateLimited#Expected: TooManyRequests
ambient-bearer-honoured#kill#ENDPOINT#new IgnoresAmbientPrincipalAttribute(), new ReadsRequestBodyAttribute()#new ReadsRequestBodyAttribute()#OAuthFailClosedTests.TokenEndpoint_IgnoresAnAmbientSessionBearer#Expected: OK
oauth-token-local-limiter#kill#LIMITS#            limiter.AddPolicy<string>(\n                RateLimitingOptions.OAuthTokenPolicyName,\n                new DistributedFixedWindowPolicy(\n                    RateLimitingOptions.OAuthTokenPolicyName,\n                    rateLimiting.OAuthToken.PermitLimit,\n                    TimeSpan.FromSeconds(rateLimiting.OAuthToken.WindowSeconds)))#            limiter.AddFixedWindowLimiter(RateLimitingOptions.OAuthTokenPolicyName, o => { o.PermitLimit = rateLimiting.OAuthToken.PermitLimit; o.Window = TimeSpan.FromSeconds(rateLimiting.OAuthToken.WindowSeconds); });#OAuthFailClosedTests.OAuthLimits_AreDecidedByTheSharedCounter#oauth-token did not ask the shared counter
oauth-authorize-local-limiter#kill#LIMITS#            limiter.AddPolicy<string>(\n                RateLimitingOptions.OAuthAuthorizePolicyName,\n                new DistributedFixedWindowPolicy(\n                    RateLimitingOptions.OAuthAuthorizePolicyName,\n                    rateLimiting.OAuthAuthorize.PermitLimit,\n                    TimeSpan.FromSeconds(rateLimiting.OAuthAuthorize.WindowSeconds)))#            limiter.AddFixedWindowLimiter(RateLimitingOptions.OAuthAuthorizePolicyName, o => { o.PermitLimit = rateLimiting.OAuthAuthorize.PermitLimit; o.Window = TimeSpan.FromSeconds(rateLimiting.OAuthAuthorize.WindowSeconds); });#OAuthFailClosedTests.OAuthLimits_AreDecidedByTheSharedCounter#oauth-authorize did not ask the shared counter
oauth-api-local-limiter#kill#LIMITS#            limiter.AddPolicy<string>(\n                RateLimitingOptions.OAuthApiPolicyName,\n                new DistributedFixedWindowPolicy(\n                    RateLimitingOptions.OAuthApiPolicyName,\n                    rateLimiting.OAuthApi.PermitLimit,\n                    TimeSpan.FromSeconds(rateLimiting.OAuthApi.WindowSeconds),\n                    RateLimitKey.ForBearer));#            limiter.AddFixedWindowLimiter(RateLimitingOptions.OAuthApiPolicyName, o => { o.PermitLimit = rateLimiting.OAuthApi.PermitLimit; o.Window = TimeSpan.FromSeconds(rateLimiting.OAuthApi.WindowSeconds); });#OAuthFailClosedTests.OAuthLimits_AreDecidedByTheSharedCounter#oauth-api did not ask the shared counter
post-authorize-allowed#kill#SERVER#                        if (!HttpMethods.IsGet(context.Transaction.GetHttpRequest()!.Method))\n                            context.Reject(Errors.InvalidRequest, "Authorization requests must use GET.");\n##OAuthFailClosedTests.AuthorizationPost_IsRefusedBeforeOpenIddictReadsIt#Sub-string not found
redirect-any-http-host#kill#REGISTRATION#uri.Host.Length != 0 || IsLoopback(uri));#uri.Host.Length != 0 || uri.Scheme == Uri.UriSchemeHttp);#OAuthClientRegistrationTests.WiderRedirectUri_IsRefused#Expected: BadRequest
redirect-fragment#hold#REGISTRATION#        && uri.Fragment.Length == 0\n##OAuthClientRegistrationTests.WiderRedirectUri_IsRefused#
localhost-refused#kill#REGISTRATION#uri.Host is "localhost" or "127.0.0.1" or "[::1]"#uri.Host is "127.0.0.1" or "[::1]"#OAuthClientRegistrationTests.AllowedRedirectUri_IsRegistered#Expected: Created
loopback-not-native#kill#REGISTRATION#        if (native)\n            descriptor.ApplicationType = ApplicationTypes.Native;\n##OAuthClientRegistrationTests.LoopbackClient_AuthorizesOnAnotherPort#Expected: OK
loopback-port-kept#kill#REGISTRATION#native ? new UriBuilder(uri) { Port = -1 }.Uri : uri#uri#OAuthClientRegistrationTests.LoopbackClient_AuthorizesOnAnotherPort#Expected: OK
loopback-query-dropped#kill#REGISTRATION#new UriBuilder(uri) { Port = -1 }#new UriBuilder(uri) { Port = -1, Query = "" }#OAuthClientRegistrationTests.LoopbackClient_AuthorizesOnAnotherPort#Expected: OK
loopback-host-merged#kill#REGISTRATION#new UriBuilder(uri) { Port = -1 }#new UriBuilder(uri) { Port = -1, Host = "localhost" }#OAuthClientRegistrationTests.LoopbackClient_OnAnotherPort_StillMatchesTheRest#Expected: BadRequest
response-normalized#kill#ENDPOINT#uri => uri.OriginalString)#uri => uri.AbsoluteUri)#OAuthClientRegistrationTests.ReturnedRedirectUri_IsUsable#Expected: OK
reserved-parameter-500#kill#ENDPOINT#catch (OpenIddictExceptions.ValidationException exception)#catch (OpenIddictExceptions.ValidationException exception) when (exception.Results.IsDefault)#OAuthClientRegistrationTests.ReservedRedirectParameter_IsARegistrationError#Expected: BadRequest
own-apps-anyones#kill#CONNECTED#db.OAuthAuthorizations.Where(authorization => authorization.Subject == subject)#db.OAuthAuthorizations.Where(authorization => authorization.Subject != null)#OAuthFailClosedTests.ConnectedApps_ListsOnlyYourOwn#Collections differ
farm-apps-not-owner-only#kill#ENDPOINT_GROUPS#            .RequireAuthorization(AuthPolicies.OwnerOnly)\n#            .RequireAuthorization()\n#OAuthFailClosedTests.FarmConnectedApps_AreOwnerOnly#Expected: Forbidden
farm-list-every-farm#kill#CONNECTED#db.Users.Where(user => user.AccountId == accountId)#db.Users.Where(user => user.AccountId != Guid.Empty)#OAuthFailClosedTests.Owner_SeesAndDisconnectsOnlyTheirOwnFarm#Collections differ
disconnect-any-farm#kill#CONNECTED#user => user.Id == userId && user.AccountId == accountId#user => user.Id == userId#OAuthFailClosedTests.Owner_SeesAndDisconnectsOnlyTheirOwnFarm#Expected: NotFound
one-authorization-revoked#kill#CONNECTED#var revoked = await authorizations.ExecuteUpdateAsync(#var revoked = await authorizations.OrderBy(authorization => authorization.CreationDate).Take(1).ExecuteUpdateAsync(#OAuthFailClosedTests.Disconnect_RevokesEveryAuthorizationOfTheApp_AndItsTokens#authorization(s) of the app stayed valid
tokens-left-valid#kill#CONNECTED#row.Application!.ClientId == clientId\n                    && (row.Status == Statuses.Valid || row.Status == Statuses.Inactive)#row.Application!.ClientId == clientId\n                    && row.Status == Statuses.Rejected#OAuthFailClosedTests.Disconnect_RevokesEveryAuthorizationOfTheApp_AndItsTokens#token(s) of the app stayed valid
authorization-alone-refuses#hold#CONNECTED#row.Application!.ClientId == clientId\n                    && (row.Status == Statuses.Valid || row.Status == Statuses.Inactive)#row.Application!.ClientId == clientId\n                    && row.Status == Statuses.Rejected#OAuthFailClosedTests.DisconnectedApp_IsRefused_OnItsNextRequest#
disconnect-does-nothing#kill#ME#        var result = await access.DisconnectAppAsync(tenant.AccountId, currentUser.UserId, clientId, ct);#        var result = Result.Success();#OAuthFailClosedTests.DisconnectedApp_IsRefused_OnItsNextRequest#a disconnected app still worked
disconnect-unaudited#kill#CONNECTED#await audit.WriteAsync(AuditActions.UserAppDisconnected,#await audit.WriteAsync(AuditActions.UserAppConnected,#OAuthFailClosedTests.Disconnect_IsAudited_WithThePersonWhoDidIt#expected one audit row per disconnect
last-used-unstamped#kill#EPOCH#                    await apps.RecordUseAsync(appAuthorizationId, context.RequestAborted);#                    { }#OAuthFailClosedTests.LastUsed_IsStampedAtMostOncePerInterval#a request did not stamp last used
last-used-every-request#kill#CONNECTED#    public static readonly TimeSpan LastUsedInterval = TimeSpan.FromMinutes(15);#    public static readonly TimeSpan LastUsedInterval = TimeSpan.Zero;#OAuthFailClosedTests.LastUsed_IsStampedAtMostOncePerInterval#last used was stamped again within the interval
last-used-once-ever#kill#CONNECTED#\n                        || EF.Property<DateTimeOffset?>(authorization, OAuthAuthorizationConfiguration.LastUsedAtUtc)\n                            < DateTimeOffset.UtcNow - LastUsedInterval))#))#OAuthFailClosedTests.LastUsed_IsStampedAtMostOncePerInterval#last used was not stamped once the interval passed
last-used-on-refusal#kill#EPOCH#                if (verdict == CredentialVerdict.Current)\n                    await apps.RecordUseAsync(#                if (verdict != CredentialVerdict.None)\n                    await apps.RecordUseAsync(#OAuthFailClosedTests.RefusedRequest_DoesNotMoveLastUsed#a refused request moved last used
bump-leaves-approval#kill#PROVIDER#authorization => authorization.Subject == subject\n#authorization => false && authorization.Subject == subject\n#OAuthFailClosedTests.PasswordChange_DisconnectsTheApp#authorization(s) stayed valid after a password change
bump-leaves-tokens#kill#PROVIDER#row => row.Subject == subject && (row.Status#row => false && row.Subject == subject && (row.Status#OAuthFailClosedTests.PasswordChange_DisconnectsTheApp#token(s) stayed valid after a password change
role-change-leaves-approval#kill#PROVIDER#authorization => authorization.Subject == subject\n#authorization => false && authorization.Subject == subject\n#OAuthFailClosedTests.RoleChange_RevokesTheToken#authorization(s) stayed valid after a role change
race-leaves-approval#kill#PROVIDER#authorization => authorization.Subject == subject\n#authorization => false && authorization.Subject == subject\n#OAuthFailClosedTests.PasswordChange_RacingTokenUse_LeavesNothingValid#authorization(s) survived the race
superseded-left-valid#kill#EPOCH#                else if (verdict == CredentialVerdict.Superseded#                else if (verdict == (CredentialVerdict)99#OAuthFailClosedTests.SupersededToken_IsRevoked_OnItsNextRequest#superseded token(s) stayed valid
superseded-revokes-approval#kill#CONNECTED#            await db.OAuthTokens\n                .Where(row => row.Id == tokenId#            await db.OAuthAuthorizations.Where(a => a.Tokens.Any(t => t.Id == tokenId))\n                .ExecuteUpdateAsync(s => s.SetProperty(a => a.Status, Statuses.Revoked), ct);\n            await db.OAuthTokens\n                .Where(row => row.Id == tokenId#OAuthFailClosedTests.SupersededToken_LeavesAReconnectionUnderTheSameApprovalWorking#the old token's refusal disconnected the reconnection
bump-keeps-token-concurrency#kill#PROVIDER#\n                    .SetProperty(row => row.ConcurrencyToken, concurrencyToken)##OAuthFailClosedTests.PasswordChange_FailsAnInFlightTokenWrite#ConcurrencyException
superseded-keeps-token-concurrency#kill#CONNECTED#\n                    .SetProperty(row => row.ConcurrencyToken, concurrencyToken), ct);#, ct);#OAuthFailClosedTests.SupersededRefusal_FailsAnInFlightTokenWrite#ConcurrencyException
disconnect-keeps-token-concurrency#kill#CONNECTED#\n                    .SetProperty(row => row.ConcurrencyToken, concurrencyToken), token);#, token);#OAuthFailClosedTests.Disconnect_FailsAnInFlightTokenWrite#ConcurrencyException
connect-unaudited#kill#ENDPOINT#            await audit.WriteAsync(reconnect ? AuditActions.UserAppReconnected : AuditActions.UserAppConnected,\n                "User", currentUser.UserId,\n                details: new { clientId = request.ClientId, appName, scopes = grantedScopes, requested = requestedScopes },\n                ct: token);\n##OAuthFailClosedTests.Approval_IsAudited_AsAConnection#Collections differ
widen-as-reconnect#kill#ENDPOINT#        var reconnect = reusable is not null;#        var reconnect = allowed.Count > 0;#OAuthFailClosedTests.WiderApproval_IsAudited_AsAConnection#a wider approval was not recorded as a connection
reconnect-as-connect#kill#ENDPOINT#reconnect ? AuditActions.UserAppReconnected : AuditActions.UserAppConnected#AuditActions.UserAppConnected#OAuthFailClosedTests.Reconnect_IsAudited_AsAReconnection#Collections differ
grant-any#kill#REGISTRATION#                || grants.Any(grant => grant is not (GrantTypes.AuthorizationCode or GrantTypes.RefreshToken))))#))#OAuthClientRegistrationTests.WiderGrant_IsRefused#Expected: BadRequest
auth-method-any#kill#REGISTRATION#request.TokenEndpointAuthMethod is not (null or ClientAuthenticationMethods.None)#request.TokenEndpointAuthMethod is ""#OAuthClientRegistrationTests.WiderGrant_IsRefused#Expected: BadRequest
name-keeps-bidi#kill#REGISTRATION#                or UnicodeCategory.Format or UnicodeCategory.PrivateUse#                or UnicodeCategory.PrivateUse#OAuthClientRegistrationTests.ClientName_IsSanitized#Strings differ
name-uncapped#kill#REGISTRATION#elements.MoveNext() && capped.Length + elements.GetTextElement().Length <= MaxNameLength#elements.MoveNext()#OAuthClientRegistrationTests.ClientName_IsSanitized#Strings differ
discovery-silent#kill#SERVER#                        context.Metadata["registration_endpoint"] =\n                            new Uri(context.AuthorizationEndpoint, "register").AbsoluteUri;\n##OAuthClientRegistrationTests.Discovery_AdvertisesTheRegistrationEndpoint#discovery does not advertise registration_endpoint
auth-methods-default#kill#SERVER#                server.Configure(options =>\n                {\n                    options.ClientAuthenticationMethods.Clear();\n                    options.ClientAuthenticationMethods.Add(ClientAuthenticationMethods.None);\n                    options.ClientAssertionTypes.Clear();\n                });\n##OAuthClientRegistrationTests.Discovery_AdvertisesOnlyPublicClientAuthentication#Assert.All() Failure
auth-secrets-accepted#kill#SERVER#options.ClientAuthenticationMethods.Clear();#options.ClientAuthenticationMethods.Remove(ClientAuthenticationMethods.PrivateKeyJwt);#OAuthFailClosedTests.ClientAuthentication_AtTheTokenEndpoint_IsRefused#Sub-string not found
assertion-types-kept#kill#SERVER#\n                    options.ClientAssertionTypes.Clear();##OAuthFailClosedTests.ClientAuthentication_AtTheTokenEndpoint_IsRefused#Sub-string not found
register-unlimited#kill#ENDPOINT#            .RequireRateLimiting(RateLimitingOptions.OAuthRegisterPolicyName)\n##OAuthClientRegistrationTests.Registration_IsRateLimitedPerClientIp_OnTheSharedCounter#Collections differ
register-process-local#kill#LIMITS#            limiter.AddPolicy<string>(\n                RateLimitingOptions.OAuthRegisterPolicyName,\n                new DistributedFixedWindowPolicy(\n                    RateLimitingOptions.OAuthRegisterPolicyName,\n                    rateLimiting.OAuthRegister.PermitLimit,\n                    TimeSpan.FromSeconds(rateLimiting.OAuthRegister.WindowSeconds)));#            limiter.AddPolicy(RateLimitingOptions.OAuthRegisterPolicyName, context => RateLimitPartition.GetFixedWindowLimiter(RateLimitKey.ForClient(context.Connection.RemoteIpAddress), _ => new FixedWindowRateLimiterOptions { PermitLimit = rateLimiting.OAuthRegister.PermitLimit, Window = TimeSpan.FromSeconds(rateLimiting.OAuthRegister.WindowSeconds) }));#OAuthClientRegistrationTests.Registration_IsRateLimitedPerClientIp_OnTheSharedCounter#the registration limit did not count on the shared counter
register-reads-bearer#kill#ENDPOINT#            .WithMetadata(new IgnoresAmbientPrincipalAttribute())\n##OAuthClientRegistrationTests.Registration_IgnoresASessionBearer#Expected: Created
tokens-unpruned#kill#PURGE#tokens.PruneAsync(pruneBefore, ct)#tokens.PruneAsync(DateTimeOffset.MinValue, ct)#OAuthPurgeTests.DeadRowsPastRetention_ArePruned_AndALiveConnectionSurvives#Collections differ
authorizations-unpruned#kill#PURGE#authorizations.PruneAsync(pruneBefore, ct)#authorizations.PruneAsync(DateTimeOffset.MinValue, ct)#OAuthPurgeTests.DeadRowsPastRetention_ArePruned_AndALiveConnectionSurvives#Collection was not empty
retention-ignored#kill#PURGE#tokens.PruneAsync(pruneBefore, ct)#tokens.PruneAsync(DateTimeOffset.UtcNow, ct)#OAuthPurgeTests.DeadRowsInsideRetention_AreKept#a revoked token was pruned inside the retention
approved-app-deleted#kill#PURGE#\n                && !application.Authorizations.Any()\n                && !application.Tokens.Any())#)#OAuthPurgeTests.DeadRowsPastRetention_ArePruned_AndALiveConnectionSurvives#the purge threw
unapproved-kept#kill#PURGE#            .ExecuteDeleteAsync(ct);#            .CountAsync(ct);#OAuthPurgeTests.UnapprovedApplication_IsDeletedOnlyAfterTheWindow#an unapproved application outlived its window
window-ignored#kill#PURGE#EF.Property<DateTimeOffset>(application, OAuthApplicationConfiguration.CreatedAtUtc)\n                    < DateTimeOffset.UtcNow - unapprovedWindow\n                && ##OAuthPurgeTests.UnapprovedApplication_IsDeletedOnlyAfterTheWindow#an unapproved application was deleted inside its window
sweep-window-dropped#kill#SWEEP#PruneRetention, UnapprovedWindow, ct)#PruneRetention, TimeSpan.Zero, ct)#OAuthPurgeTests.Sweep_RunsOnlyOnTheLeader#the sweep deleted an application inside its window
follower-sweeps#kill#WORKER#            if (leadership == LeaseStatus.Follower)\n            {\n#            if (leadership == LeaseStatus.Follower)\n            {\n                foreach (var sweep in sweeps ?? []) await sweep.RunAsync(stoppingToken);\n#OAuthPurgeTests.Sweep_RunsOnlyOnTheLeader#a follower ran the OAuth sweep
sweep-unwired#kill#WORKER#            await sweep.RunAsync(ct);#            _ = sweep;#OAuthPurgeTests.Sweep_RunsOnlyOnTheLeader#the leader did not run the OAuth sweep
stamp-trigger-missing#kill#STAMP_MIGRATION#                CREATE TRIGGER "TR_OpenIddictApplications_BusinessRecordTimestamps"\n                BEFORE INSERT OR UPDATE ON "OpenIddictApplications"\n                FOR EACH ROW EXECUTE FUNCTION "StampCreatedBusinessRecord"();#                SELECT 1;#OAuthApplicationCreatedAtTests.SuppliedCreatedAt_IsReplacedByTheDatabaseStamp#the database kept a supplied creation time
stamp-insert-only#kill#STAMP_MIGRATION#BEFORE INSERT OR UPDATE ON "OpenIddictApplications"#BEFORE INSERT ON "OpenIddictApplications"#OAuthApplicationCreatedAtTests.Updates_KeepCreatedAtUtc#an update changed CreatedAtUtc
stamp-sent-by-ef#kill#STAMP_CONFIG#BusinessRecordModel.ConfigureCreatedTimestamp(builder.Property<DateTimeOffset>(CreatedAtUtc));#builder.Property<DateTimeOffset>(CreatedAtUtc).ValueGeneratedOnAdd();#OAuthApplicationCreatedAtTests.EfInsert_ReadsBackTheDatabaseStamp#EF kept a creation time the database replaced
switch-new-farm-off#kill#ACCOUNT#    public bool AllowConnectedApps { get; private set; } = true;#    public bool AllowConnectedApps { get; private set; }#OAuthFailClosedTests.ConnectedApps_AreOnByDefault_ForNewAndExistingFarms#a new farm starts with connected apps off
switch-existing-farms-off#kill#SWITCH_MIGRATION#                defaultValue: true);#                defaultValue: false);#OAuthFailClosedTests.ConnectedApps_AreOnByDefault_ForNewAndExistingFarms#the migration turned connected apps off
switch-not-owner-only#kill#ACCOUNT_ENDPOINTS#        group.MapPut("/connected-apps", SetConnectedApps)\n            .RequireAuthorization(AuthPolicies.OwnerOnly)#        group.MapPut("/connected-apps", SetConnectedApps)\n            .RequireAuthorization()#OAuthFailClosedTests.ConnectedAppsSwitch_IsOwnerOnly#Expected: Forbidden
switch-token-unchecked#kill#VERIFIER#        if (connectedApp && credentialState.AccountAllowsConnectedApps != true)\n            return CredentialVerdict.ConnectedAppsOff;\n##OAuthFailClosedTests.ConnectedAppsOff_RefusesAnExistingToken_OnTheNextRequest#Expected: Unauthorized
switch-token-unrecognised#kill#EPOCH#                    context.User.HasClaim(claim => claim.Type == OpenIddictConstants.Claims.ClientId),#                    false,#OAuthFailClosedTests.ConnectedAppsOff_RefusesAnExistingToken_OnTheNextRequest#Expected: Unauthorized
switch-refuses-sessions#kill#EPOCH#                    context.User.HasClaim(claim => claim.Type == OpenIddictConstants.Claims.ClientId),#                    true,#OAuthFailClosedTests.ConnectedAppsOff_LeavesSessionsAlone#Expected: OK
switch-off-sticks#kill#ACCOUNT#        AllowConnectedApps = allow;#        AllowConnectedApps = AllowConnectedApps && allow;#OAuthFailClosedTests.ConnectedAppsBackOn_RestoresTheConnection#Expected: OK
switch-consent-unchecked#kill#ENDPOINT#        if ((await farm.GetSettingsAsync(ct))?.AllowConnectedApps != true)\n            return Results.Problem("This farm doesn't allow connected apps. Ask an Owner.",\n                statusCode: StatusCodes.Status403Forbidden, title: ConnectedAppsOff);\n##OAuthFailClosedTests.ConnectedAppsOff_RefusesConsent_BeforeThePassword_AndIssuesNoCode#Expected: Forbidden
switch-registration-checked#kill#ENDPOINT#        ClientRegistrationRequest request, IOpenIddictApplicationManager applications, CancellationToken ct)\n    {\n#        ClientRegistrationRequest request, IOpenIddictApplicationManager applications, IFarmModule farm, CancellationToken ct)\n    {\n        if ((await farm.GetSettingsAsync(ct))?.AllowConnectedApps != true) return RegistrationError("access_denied", "off");\n#OAuthFailClosedTests.ConnectedAppsOff_LeavesRegistrationAlone#Expected: Created
switch-unaudited#kill#SWITCH_HANDLER#                before = new { AllowConnectedApps = before },#                before = new { },#OAuthFailClosedTests.ConnectedAppsSwitch_IsAudited_WithTheOwnerAsActor#Expected: "true"
switch-race-unversioned#kill#ACCOUNT#        AllowConnectedApps = allow;\n        Version++;#        AllowConnectedApps = allow;#OAuthFailClosedTests.ConnectedAppsSwitch_TwoOwnersAtOneVersion_ExactlyOneWins#Expected: 1
cimd-mixed-answer-admitted#kill#FETCHER#!addresses.All(address => IsPublic(address)#!addresses.Any(address => IsPublic(address)#ClientMetadataFetcherTests.MixedAnswer_IsRefused_WhicheverAddressComesFirst#Strings differ
cimd-mapped-admitted#hold#FETCHER#!address.IsIPv4MappedToIPv6 && GlobalUnicastV6.Contains(address)#GlobalUnicastV6.Contains(address)#ClientMetadataFetcherTests.SpecialUseAddress_IsRefused_BeforeAnyConnection#
cimd-private-hosts-mapped-admitted#kill#FETCHER#privateHosts.Contains(host) && !address.IsIPv4MappedToIPv6#privateHosts.Contains(host)#ClientMetadataFetcherTests.PrivateHosts_AdmitsOnlyTheNamedHost_OnAPrivateNetwork#Values differ
cimd-v6-not-allow-list#kill#FETCHER#!address.IsIPv4MappedToIPv6 && GlobalUnicastV6.Contains(address)#!address.IsIPv4MappedToIPv6#ClientMetadataFetcherTests.SpecialUseAddress_IsRefused_BeforeAnyConnection#Strings differ
cimd-private-v4-admitted#kill#FETCHER#"0.0.0.0/8", "10.0.0.0/8", #"0.0.0.0/8", #ClientMetadataFetcherTests.SpecialUseAddress_IsRefused_BeforeAnyConnection#Strings differ
cimd-link-local-admitted#kill#FETCHER#"127.0.0.0/8", "169.254.0.0/16", #"127.0.0.0/8", #ClientMetadataFetcherTests.SpecialUseAddress_IsRefused_BeforeAnyConnection#Strings differ
cimd-cgnat-admitted#kill#FETCHER#"10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8"#"10.0.0.0/8", "127.0.0.0/8"#ClientMetadataFetcherTests.SpecialUseAddress_IsRefused_BeforeAnyConnection#Strings differ
cimd-rebinding#kill#FETCHER#return await transport.Dial(new IPEndPoint(addresses[0], context.DnsEndPoint.Port), ct);#return await transport.Dial(new IPEndPoint((await transport.Resolve(host, ct))[0], context.DnsEndPoint.Port), ct);#ClientMetadataFetcherTests.Connection_IsPinnedToTheVettedAddress#metadata.unreachable
cimd-private-hosts-any-name#kill#FETCHER#|| privateHosts.Contains(host) && #|| privateHosts.Count > 0 && #ClientMetadataFetcherTests.PrivateHosts_AdmitsOnlyTheNamedHost_OnAPrivateNetwork#Values differ
cimd-private-hosts-loopback#kill#FETCHER#{ "10.0.0.0/8", "100.64.0.0/10", "172.16.0.0/12", "192.168.0.0/16", "fc00::/7" }#{ "0.0.0.0/0", "fc00::/7" }#ClientMetadataFetcherTests.PrivateHosts_AdmitsOnlyTheNamedHost_OnAPrivateNetwork#Values differ
cimd-redirect-followed#kill#FETCHER#AllowAutoRedirect = false,#AllowAutoRedirect = true,#ClientMetadataFetcherTests.Redirect_IsNotFollowed#Strings differ
cimd-any-2xx#kill#FETCHER#if (response.StatusCode != HttpStatusCode.OK)#if (!response.IsSuccessStatusCode)#ClientMetadataFetcherTests.OnlyOk_IsAccepted#Strings differ
cimd-content-type-unchecked#kill#FETCHER#if (!string.Equals(response.Content.Headers.ContentType?.MediaType, "application/json", StringComparison.OrdinalIgnoreCase))#if (response.Content.Headers.ContentType is null)#ClientMetadataFetcherTests.OtherContentType_IsRefused#Strings differ
cimd-stream-uncapped#kill#FETCHER#            if (length > MaxBodyBytes)\n#            if (length > MaxBodyBytes + 1)\n#ClientMetadataFetcherTests.StreamedBody_IsCappedWhileReading#Values differ
cimd-declared-length-unchecked#kill#FETCHER#if (response.Content.Headers.ContentLength > MaxBodyBytes)#if (response.Content.Headers.ContentLength > MaxBodyBytes * 10_000)#ClientMetadataFetcherTests.DeclaredLength_OverTheCap_IsRefusedBeforeReading#Strings differ
cimd-body-no-deadline#kill#FETCHER#body.ReadAsync(buffer.AsMemory(length), timeout.Token)#body.ReadAsync(buffer.AsMemory(length), ct)#ClientMetadataFetcherTests.SlowBody_StopsAtTheDeadline#Strings differ
cimd-no-deadline#kill#FETCHER#        timeout.CancelAfter(_deadline);\n##ClientMetadataFetcherTests.SlowConnect_StopsAtTheDeadline#the connect held the fetch
cimd-cookies-kept#kill#FETCHER#UseCookies = false,#UseCookies = true,#ClientMetadataFetcherTests.Request_CarriesNoCookie_AndAnHonestUserAgent#Collections differ
cimd-proxy-used#kill#FETCHER#UseProxy = false,#UseProxy = true,#ClientMetadataFetcherTests.Handler_FollowsNoRedirect_UsesNoProxy_KeepsNoCookies#Assert.False() Failure
cimd-lifetime-unclamped#kill#FETCHER#Math.Clamp((cacheControl?.MaxAge ?? Default).Ticks, Floor.Ticks, Ceiling.Ticks)#(cacheControl?.MaxAge ?? Default).Ticks#ClientMetadataFetcherTests.Lifetime_FollowsCacheControl_WithinTheBounds#Values differ
cimd-no-cache-kept-long#kill#FETCHER#cacheControl is { NoStore: true } or { NoCache: true }#cacheControl is { NoStore: true }#ClientMetadataFetcherTests.Lifetime_FollowsCacheControl_WithinTheBounds#Values differ
cimd-client-id-case#kill#REGISTRATION#|| clientId.GetString() != documentUrl)#|| !string.Equals(clientId.GetString(), documentUrl, StringComparison.OrdinalIgnoreCase))#ClientMetadataTests.Document_NamingAnotherClientId_IsRefused#Strings differ
cimd-secret-allowed#kill#REGISTRATION#if (root.TryGetProperty("client_secret", out _) || root.TryGetProperty("client_secret_expires_at", out _))#if (root.TryGetProperty("client_secret_x", out _))#ClientMetadataTests.UntrustedDocument_IsRefused#Strings differ
cimd-duplicate-keys#kill#REGISTRATION#AllowDuplicateProperties = false#AllowDuplicateProperties = true#ClientMetadataTests.UntrustedDocument_IsRefused#Strings differ
cimd-url-noncanonical#kill#REGISTRATION#|| url.AbsolutePath == "/" || url.AbsoluteUri != clientId)#|| url.AbsolutePath == "/")#ClientMetadataTests.OtherForms_AreRefused#Strings differ
cimd-url-query#kill#REGISTRATION#url.Query.Length != 0 || ##ClientMetadataTests.OtherForms_AreRefused#Strings differ
cimd-url-ip-literal#kill#REGISTRATION# || url.HostNameType != UriHostNameType.Dns##ClientMetadataTests.OtherForms_AreRefused#Strings differ
cimd-url-length#kill#REGISTRATION#if (clientId.Length > MaxDocumentUrlLength)#if (clientId.Length > 2 * MaxDocumentUrlLength)#ClientMetadataTests.Url_LongerThanTheColumn_IsRefused#Strings differ
cimd-cache-ignored#kill#DOCUMENTS#ExpiresAt(await applications.GetPropertiesAsync(row, ct)) > clock.GetUtcNow())#ExpiresAt(await applications.GetPropertiesAsync(row, ct)) > DateTimeOffset.MaxValue)#OAuthFailClosedTests.StoredCopy_IsReused_UntilItExpires#Assert.Single() Failure
cimd-never-refetched#kill#DOCUMENTS#ExpiresAt(await applications.GetPropertiesAsync(row, ct)) > clock.GetUtcNow())#ExpiresAt(await applications.GetPropertiesAsync(row, ct)) > DateTimeOffset.MinValue)#OAuthFailClosedTests.Refetch_AppliesTheNewDocument#Expected: BadRequest
cimd-update-skipped#kill#DOCUMENTS#                await applications.UpdateAsync(row, descriptor.Value, ct);#                await Task.CompletedTask;#OAuthFailClosedTests.Refetch_AppliesTheNewDocument#Expected: BadRequest
cimd-per-url-budget#kill#DOCUMENTS#.Count <= PerUrlBudget.Limit\n#.Count <= PerUrlBudget.Limit * 10\n#OAuthFailClosedTests.FailingUrl_IsFetchedOnlyWithinItsBudget#Expected: 10
cimd-offered-none-ignored#kill#REGISTRATION#request = request with { TokenEndpointAuthMethod = ClientAuthenticationMethods.None };#request = request with { TokenEndpointAuthMethod = request.TokenEndpointAuthMethod };#OAuthFailClosedTests.DocumentOfferingNone_BesideASignedAssertion_ReachesConsent#Expected: OK
cimd-offered-without-none#kill#REGISTRATION#                if (!offered.Contains(ClientAuthenticationMethods.None))\n                    return InvalidMetadata(PublicClientsOnly);\n##OAuthFailClosedTests.DocumentNotOfferingNone_IsRefused_AndNotStored#Expected: BadRequest
cimd-global-budget#kill#DOCUMENTS#.Count <= GlobalBudget.Limit;#.Count <= GlobalBudget.Limit * 10;#OAuthFailClosedTests.ManyUrls_ShareOneGlobalBudget#Expected: 60
cimd-race-unhandled#kill#DOCUMENTS#catch (Exception exception) when (exception is OpenIddictExceptions.ValidationException\n            or OpenIddictExceptions.ConcurrencyException\n            || exception is DbUpdateException { InnerException: PostgresException { SqlState: PostgresErrorCodes.UniqueViolation } })#catch (Exception exception) when (exception is OpenIddictExceptions.ConcurrencyException)#OAuthFailClosedTests.ConcurrentFirstRequests_StoreOneRow#Assert.All() Failure
cimd-issuer-in-redirect-stored#kill#DOCUMENTS#                return Refuse(Errors.InvalidRequest, string.Join(" ", validation.Results.Select(result => result.ErrorMessage)));#                return Result.Success();#OAuthFailClosedTests.DocumentWithAnIssuerInItsRedirect_IsRefused_AndNotStored#Assert.Contains() Failure
cimd-disabled-still-fetches#kill#DOCUMENTS#        if (!options.Enabled)#        if (options.Enabled && !options.Enabled)#OAuthFailClosedTests.TurnedOff_NeitherAdvertisesNorFetches#Expected: BadRequest
cimd-not-advertised#kill#SERVER#context.Metadata["client_id_metadata_document_supported"] = true;#context.Metadata["client_id_metadata_document_supported"] = false;#OAuthFailClosedTests.Discovery_AdvertisesMetadataDocuments#discovery does not advertise
cimd-handler-unregistered#kill#SERVER#                server.AddEventHandler(ClientMetadataDocuments.Descriptor);\n##OAuthFailClosedTests.MetadataClient_ConnectsListsAuditsAndDisconnects_LikeAnyOther#Expected: OK
cimd-consent-domain-hidden#kill#ENDPOINT#                ClientMetadata.VerifiedDomain(request.ClientId),#                null,#OAuthFailClosedTests.Consent_AndPreview_NameTheVerifiedDomain#Strings differ
cimd-preview-domain-hidden#kill#ENDPOINT#                    verifiedDomain = ClientMetadata.VerifiedDomain(clientId),#                    verifiedDomain = (string?)null,#OAuthFailClosedTests.Consent_AndPreview_NameTheVerifiedDomain#Strings differ
cimd-disconnect-by-path#kill#ME#group.MapDelete("/connected-apps", DisconnectApp)#group.MapDelete("/connected-apps/{clientId}", DisconnectApp)#OAuthFailClosedTests.MetadataClient_ConnectsListsAuditsAndDisconnects_LikeAnyOther#Expected: NoContent
cimd-interrupted-body-escapes#kill#FETCHER#catch (Exception exception) when (exception is HttpRequestException or IOException)#catch (HttpRequestException)#ClientMetadataFetcherTests.InterruptedBody_IsUnreachable#the fetch threw
cimd-as112-v6-admitted#kill#FETCHER#"2002::/16", "2620:4f:8000::/48", #"2002::/16", #ClientMetadataFetcherTests.SpecialUseAddress_IsRefused_BeforeAnyConnection#Strings differ
cimd-lone-surrogate-escapes#kill#REGISTRATION#catch (Exception exception) when (exception is JsonException or InvalidOperationException)#catch (JsonException)#ClientMetadataTests.LoneSurrogate_InAnyStringField_IsInvalidMetadata#the document threw
cimd-client-id-unchecked#kill#REGISTRATION#\n                || clientId.GetString() != documentUrl)#)#ClientMetadataTests.Document_NamingAnotherClientId_IsRefused#Strings differ
cimd-duplicate-client-refused#kill#DOCUMENTS#                && !(row is null && IsOnlyDuplicateClientId(validation) && await StoredMeanwhileAsync(clientId, ct)))#)#OAuthFailClosedTests.SecondRequest_MeetingTheFirstsCopy_UsesIt#Expected: OK
cimd-stale-fallback-restored#kill#DOCUMENTS#            return Refuse(Errors.TemporarilyUnavailable, "Too many metadata documents were fetched recently. Try again later.");#            return row is not null ? Result.Success() : Refuse(Errors.TemporarilyUnavailable, "Too many metadata documents were fetched recently. Try again later.");#OAuthFailClosedTests.RemovedDocument_IsNotRevived_ByDrainingTheBudget#Expected: BadRequest
cimd-mixed-validation-recovered#kill#DOCUMENTS#row is null && IsOnlyDuplicateClientId(validation) && #row is null && #OAuthFailClosedTests.SecondRequest_WithAnInvalidDocument_IsRefused_DespiteTheFirstsCopy#Expected: BadRequest
cimd-idempotency-query-ignored#kill#IDEMPOTENCY#        if (request.QueryString.HasValue)#        if (request.ContentLength < 0)#OAuthFailClosedTests.Disconnect_ReusingAKeyForAnotherApp_IsAConflict_NotAReplay#Expected: Conflict
cimd-response-type-fetched#kill#DOCUMENTS#if (context.Request.ResponseType != ResponseTypes.Code)#if (context.Request.ResponseType == "unchecked")#OAuthFailClosedTests.MalformedRequest_IsRefused_BeforeAnyFetch#Assert.Empty() Failure
cimd-pkce-fetched#kill#DOCUMENTS#if (string.IsNullOrEmpty(context.Request.CodeChallenge) || context.Request.CodeChallengeMethod != CodeChallengeMethods.Sha256)#if (context.Request.CodeChallengeMethod == "unchecked")#OAuthFailClosedTests.MalformedRequest_IsRefused_BeforeAnyFetch#Assert.Empty() Failure
cimd-approved-shares-strangers-budget#kill#DOCUMENTS#approved: await IsApprovedAsync(scope, applications, row, ct)#approved: false#OAuthFailClosedTests.ApprovedApp_IsRefreshed_PastADrainedGlobalBudget#an approved app was refused
cimd-everyone-gets-approved-budget#kill#DOCUMENTS#approved: await IsApprovedAsync(scope, applications, row, ct)#approved: true#OAuthFailClosedTests.ApprovedApp_IsRefreshed_PastADrainedGlobalBudget#an approved app was refused
mcp-stateful#kill#MCP#options.SessionMode = HttpServerSessionMode.Stateless#options.SessionMode = HttpServerSessionMode.Stateful#Mcp.McpEndpointTests.Transport_IsStateless_WithNoSessionHook#Stateful
mcp-stateful-sweep-runs#kill#MCP#options.SessionMode = HttpServerSessionMode.Stateless#options.SessionMode = HttpServerSessionMode.Stateful#Mcp.McpEndpointTests.IdleSessionSweep_IsRegistered_ButNeverStarts#Assert.Null() Failure
mcp-session-hook#kill#MCP#options => options.SessionMode = HttpServerSessionMode.Stateless)#options => { options.SessionMode = HttpServerSessionMode.Stateless; options.ConfigureSessionOptions = (_, _, _) => Task.CompletedTask; })#Mcp.McpEndpointTests.Transport_IsStateless_WithNoSessionHook#Assert.Null() Failure
mcp-body-unclassified#kill#MCP#new ReadsRequestBodyAttribute(), ##Mcp.McpEndpointTests.McpPost_CarriesTheBodyCap_TheBudget_AndTheOAuthGate#Assert.NotNull() Failure
mcp-body-uncapped#kill#MCP#\n            .WithMaxRequestBodyBytes(MaxRequestBodyBytes)##Mcp.McpEndpointTests.OversizedBody_IsRefused#Expected: RequestEntityTooLarge
mcp-idempotency-unmarked#kill#MCP#, new HandlesOwnIdempotencyAttribute()##Mcp.McpEndpointTests.McpMessages_WithoutAnIdempotencyKey_AreServed#Expected: OK
mcp-idempotency-second-bearer#kill#ENDPOINT#.WithMetadata(new IgnoresAmbientPrincipalAttribute(), new ReadsRequestBodyAttribute())#.WithMetadata(new IgnoresAmbientPrincipalAttribute(), new ReadsRequestBodyAttribute(), new HandlesOwnIdempotencyAttribute())#Mcp.McpEndpointTests.IdempotencyExemption_IsCarriedByTheMcpPostAlone#Assert.Single() Failure
mcp-idempotency-exemption-ignored#kill#IDEMPOTENCY#GetMetadata<HandlesOwnIdempotencyAttribute>() is not null)#GetMetadata<HandlesOwnIdempotencyAttribute>() is null && false)#Mcp.McpEndpointTests.McpMessages_WithoutAnIdempotencyKey_AreServed#Expected: OK
mcp-tools-list-unfiltered#kill#MCP#\n            .AddAuthorizationFilters()##Mcp.McpAuthorizationTests.ToolsList_ShowsOnlyToolsTheRoleAndScopesAllow#Request failed (remote): An error occurred.
mcp-read-scope-policy-wrong#kill#POLICIES#new OAuthScopeRequirement(OAuthScopes.ReadFarm)#new OAuthScopeRequirement(OAuthScopes.WriteDailyEntries)#Mcp.McpAuthorizationTests.ToolsList_ShowsOnlyToolsTheRoleAndScopesAllow#Collections differ
mcp-get-falls-to-spa#kill#MCP#        app.MapMethods(Path, [HttpMethods.Get, HttpMethods.Head], (HttpResponse response) =>#        app.MapMethods(Path + "/unused", [HttpMethods.Get, HttpMethods.Head], (HttpResponse response) =>#Mcp.McpEndpointTests.GetAndHead_Get405#Expected: MethodNotAllowed
shared-check-unchallenged#kill#EPOCH#                CluckworkMcp.AddChallenge(context, "error=\"invalid_token\"");\n##Mcp.McpAuthorizationTests.SharedCheck_RefusesTheConnection_WithAChallenge#Strings differ
rpc-429-no-retry-after#kill#LIMITS#context.HttpContext.Response.Headers.RetryAfter =#var unusedRetryAfter =#Mcp.McpAuthorizationTests.OverTheBudget_Gets429_AsAJsonRpcError#no Retry-After
tool-walk-declared-only#kill#TOOL_SURFACE#        BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static | BindingFlags.Instance;#        BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static | BindingFlags.Instance | BindingFlags.DeclaredOnly;#Mcp.McpToolSurfaceTests.InheritedToolMethod_IsGatedByItsDeclaringType#Assert.Contains() Failure
tool-walk-reflected-type-gates#kill#TOOL_SURFACE#.Concat(method.DeclaringType!.GetCustomAttributes(inherit: true))#.Concat(method.ReflectedType!.GetCustomAttributes(inherit: true))#Mcp.McpToolSurfaceTests.InheritedToolMethod_IsGatedByItsDeclaringType#Assert.Contains() Failure
tool-walk-finds-nothing#kill#TOOL_SURFACE#Where(m => HasAttribute(m, "McpServerToolAttribute"))#Where(m => HasAttribute(m, "NoSuchAttribute"))#Mcp.McpEndpointTests.ToolWalk_ReachesEveryToolTheSdkRegisters#Values differ
mcp-mapped-without-issuer#kill#ENDPOINT_GROUPS#                .MapOAuthEndpoints();\n            app.MapCluckworkMcp();\n        }#                .MapOAuthEndpoints();\n        }\n        app.MapCluckworkMcp();#Mcp.McpEndpointTests.WithoutAnIssuer_McpIsNotMapped#WithHttpTransport
audience-unchecked#kill#SERVER#\n                validation.AddAudiences(resource);##Mcp.McpAuthorizationTests.TokenIssuedForAnotherResource_IsRefused#Expected: Unauthorized
audience-unchecked-unbound#kill#SERVER#\n                validation.AddAudiences(resource);##Mcp.McpAuthorizationTests.TokenWithoutTheMcpAudience_IsRefused#Expected: Unauthorized
resource-not-stamped#kill#SERVER#context.Principal!.SetResources(context.Request!.GetResources() is { IsEmpty: false } asked\n                                ? asked\n                                : [resource]);#_ = resource;#Mcp.McpAuthorizationTests.TokenForMcp_IsAccepted#Expected: OK
default-resource-dropped#kill#SERVER#                                : [resource]);#                                : []);#Mcp.McpAuthorizationTests.TokenForMcp_IsAccepted#Expected: OK
resource-unregistered#kill#SERVER#\n                    .RegisterResources(resource)##Mcp.McpAuthorizationTests.TokenForMcp_IsAccepted#Expected: OK
challenge-without-metadata#kill#IDENTITY#? McpAuthenticationDefaults.AuthenticationScheme#? "OpenIddict.Validation.AspNetCore"#Mcp.McpAuthorizationTests.NoToken_Gets401_NamingTheProtectedResourceMetadata#Strings differ
metadata-from-request-host#kill#MCP#\n            options.ResourceMetadataUri = new Uri(resource, "/.well-known/oauth-protected-resource" + resource.AbsolutePath);##Mcp.McpAuthorizationTests.Challenge_NamesTheIssuer_NotTheRequestHost#Sub-string not found
insufficient-scope-unannounced#kill#FORBIDDEN#var onlyScopesFailed = failed.Count > 0 && failed.All(r => r is OAuthScopeRequirement);#var onlyScopesFailed = false;#Mcp.McpAuthorizationTests.TokenWithoutAnMcpScope_Gets403InsufficientScope#Strings differ
rpc-429-as-problem#kill#LIMITS#if (policyName == RateLimitingOptions.OAuthApiPolicyName)\n                {\n                    await WriteJsonRpcTooManyRequestsAsync#if (policyName == "none")\n                {\n                    await WriteJsonRpcTooManyRequestsAsync#Mcp.McpAuthorizationTests.OverTheBudget_Gets429_AsAJsonRpcError#not a JSON-RPC error
route-tightened#kill#FLOCK_ENDPOINTS#.WithName("ListFlocks")#.WithName("ListFlocks").RequireAuthorization(AuthPolicies.AdminOnly)#Mcp.McpRouteParityTests.RealTree_EveryToolMirrorsARoute_AndAdmitsNoRoleItDenies#which ListFlocks denies
route-renamed#kill#STOCK_ENDPOINTS#.WithName("ListEggLots")#.WithName("ListEggLotsRenamed")#Mcp.McpRouteParityTests.RealTree_EveryToolMirrorsARoute_AndAdmitsNoRoleItDenies#mirrors 'ListEggLots', which no endpoint is named
tool-mirrors-nothing#kill#STOCK_TOOLS#[MirrorsRoute("GetStock")]##Mcp.McpRouteParityTests.RealTree_EveryToolMirrorsARoute_AndAdmitsNoRoleItDenies#declares no [MirrorsRoute]
read-tool-unpaged#kill#STOCK_TOOLS#public async Task<McpPage<StockRow>> ReadStockAsync#public async Task<object> ReadStockAsync#Mcp.McpToolSurfaceTests.RealTree_EveryReadToolReturnsAPage#return Task<McpPage<T>>
page-without-lookahead#kill#PAGE#var rows = await fetch(take + 1, skip, ct);#var rows = await fetch(take, skip, ct);#Mcp.McpPageTests.AsksForOneRowPastTheClampedLimit#Collections differ
page-lookahead-ignored#kill#PAGE#if (rows.Count <= take)#if (rows.Count <= take + 1)#Mcp.McpPageTests.MoreThanTheLimit_KeepsThePage_AndContinuesAfterIt#Collections differ
page-offset-clamped-back#kill#PAGE#var skip = Math.Max(offset, 0);#var skip = Math.Clamp(offset, 0, int.MaxValue - McpPage.MaxLimit);#Mcp.McpPageTests.NearTheIntegerLimit_ContinuesForward_ThenRefuses#No exception was thrown
page-next-overflows#kill#PAGE#if (next > int.MaxValue)#if (next > int.MaxValue + 1000L)#Mcp.McpPageTests.NearTheIntegerLimit_ContinuesForward_ThenRefuses#No exception was thrown
page-uncapped#kill#PAGE#Math.Clamp(limit, 1, McpPage.MaxLimit)#Math.Max(limit, 1)#Mcp.McpPageTests.AsksForOneRowPastTheClampedLimit#Collections differ
flock-id-unchecked#kill#FLOCK_TOOLS#return (await lookup.GetDisplayNamesAsync([id], ct)).GetValueOrDefault(id) ?? throw NotFound(flock);#return new FlockReference(id, flock, Cluckwork.Domain.Modules.FlockManagement.Contracts.FlockStatus.Active);#Mcp.McpReadToolsTests.CrossFarmBearer_ReadsNothingOfTheOtherFarm#"items":[]
flock-scope-ignored#kill#FLOCK_SCOPE#IsUnrestricted = unrestricted;#IsUnrestricted = true;#Mcp.McpReadToolsTests.AssignedWorker_ReadsOnlyTheirFlocks#Collections differ
shared-name-first-match#kill#FLOCK_TOOLS#FlockNameResolution.Ambiguous ambiguous => throw new McpException(#FlockNameResolution.Ambiguous ambiguous when ambiguous.Candidates.Count > 0 => ambiguous.Candidates[0], FlockNameResolution.Ambiguous ambiguous => throw new McpException(#Mcp.McpReadToolsTests.SharedFlockName_IsRefusedWithTheCandidates_AndAnIdResolvesIt#"items":[
reply-free-text#kill#STOCK_TOOLS#string ReferenceType, Guid ReferenceId, DateTimeOffset RecordedAtUtc);#string ReferenceType, Guid ReferenceId, DateTimeOffset RecordedAtUtc, string? Reason = null);#Mcp.McpToolSurfaceTests.RealTree_ReadToolRepliesReturnOnlyReviewedText#Collections differ
movements-paged-in-memory#kill#MOVEMENT_REPO#await ByLot(eggLotId).Skip(offset).Take(limit).ToListAsync(ct);#(await ByLot(eggLotId).ToListAsync(ct)).Skip(offset).Take(limit).ToList();#Mcp.McpReadToolsTests.LotMovementPage_ReadsOnlyThePageFromTheDatabase#Collections differ
name-resolution-unbounded#kill#FLOCK_REPO#.OrderBy(f => f.Id)\n            .Take(limit)#.OrderBy(f => f.Id)#Mcp.McpReadToolsTests.SharedFlockName_ListsBoundedCandidates_AndReadsBoundedRows#Collections differ
name-candidates-uncapped#kill#FLOCK_LOOKUP#[.. many.Take(FlockNameResolution.MaxCandidates)]#many#Mcp.McpReadToolsTests.SharedFlockName_ListsBoundedCandidates_AndReadsBoundedRows#Values differ
text-walk-namespace-bound#kill#TEXT_WALK#        if (!seen.Add(type))#        if (type.Namespace?.StartsWith("Cluckwork.Api") != true || !seen.Add(type))#Mcp.McpToolSurfaceTests.TextWalk_ReachesNestedCollectionAndOpaqueText#Assert.Contains() Failure
text-walk-skips-elements#kill#TEXT_WALK#if (ElementType(type) is { } element)#if (ElementType(type) is { } element && type.IsArray)#Mcp.McpToolSurfaceTests.TextWalk_ReachesNestedCollectionAndOpaqueText#Assert.Contains() Failure
text-walk-ignores-conditional#kill#TEXT_WALK#&& p.GetCustomAttribute<JsonIgnoreAttribute>()?.Condition != JsonIgnoreCondition.Always)#&& p.GetCustomAttribute<JsonIgnoreAttribute>() is null)#Mcp.McpToolSurfaceTests.TextWalk_FollowsTheSerializer_OnIgnoredProperties#Collections differ
egg-lot-scope-ignored#kill#DB_CONTEXT#builder.Entity<EggLot>().HasQueryFilter(e =>\n            e.AccountId == tenant.AccountId\n            && (flockScope.IsUnrestricted || flockScope.AssignedFlockIds.Contains(e.FlockId)));#builder.Entity<EggLot>().HasQueryFilter(e =>\n            e.AccountId == tenant.AccountId);#Mcp.McpReadToolsTests.AssignedWorker_ReadsOnlyTheirFlocksEggs#Values differ
reply-minor-units#kill#COMMERCE_TOOLS#string? DiscountReason, IReadOnlyList<SalesOrderLine> Lines);#string? DiscountReason, IReadOnlyList<SalesOrderLine> Lines, long? OutstandingMinorUnits = null);#Mcp.McpToolSurfaceTests.RealTree_ToolRepliesCarryNoMinorUnits#SalesOrderRow.OutstandingMinorUnits
balances-paged-in-memory#kill#PAYMENT_REPO#await Balances().Skip(offset).Take(limit).ToListAsync(ct);#(await Balances().ToListAsync(ct)).Skip(offset).Take(limit).ToList();#Mcp.McpCommerceToolsTests.BalancePage_ReadsOnlyThePageFromTheDatabase#Collections differ
balances-no-tie-break#kill#PAYMENT_REPO#orderby b.Total - b.Paid descending, b.CustomerId#orderby b.Total - b.Paid descending#Mcp.McpCommerceToolsTests.BalancePages_OrderByOutstanding_ThenCustomerId#Collections differ
money-tier-ignored#kill#COMMERCE_TOOLS#var settlement = !maySeeMoney ? SettlementScope.Hidden#var settlement = false ? SettlementScope.Hidden#Mcp.McpCommerceToolsTests.Worker_ListsOrdersWithoutWhatTheyOwe_AndCannotFilterByIt#Assert.Null() Failure
payments-wider-than-route#kill#COMMERCE_TOOLS#    [Authorize(Policy = AuthPolicies.SalesAccess)]\n    [Authorize(Policy = AuthPolicies.FarmReadScope)]\n    [MirrorsRoute("ListOrderPayments")]#    [Authorize(Policy = AuthPolicies.SalesFlow)]\n    [Authorize(Policy = AuthPolicies.FarmReadScope)]\n    [MirrorsRoute("ListOrderPayments")]#Mcp.McpRouteParityTests.RealTree_EveryToolMirrorsARoute_AndAdmitsNoRoleItDenies#admits Worker, which ListOrderPayments denies
customer-note-returned#kill#COMMERCE_TOOLS#public sealed record CustomerRow(Guid CustomerId, string Name);#public sealed record CustomerRow(Guid CustomerId, string Name, string? Note = null);#Mcp.McpToolSurfaceTests.RealTree_ReadToolRepliesReturnOnlyReviewedText#Collections differ
balance-currency-assumed#kill#COMMERCE_TOOLS#McpMoney.From(minorUnits, settings.CurrencyCode, settings.CurrencyMinorUnit)#McpMoney.From(minorUnits, settings.CurrencyCode, 2)#Mcp.McpCommerceToolsTests.Amounts_AreDecimalsInTheirCurrencysPrecision#Values differ
customers-route-admin-only#kill#ENDPOINT_GROUPS#        app.MapGroup("/api/v1/customers")\n            .WithTags("Customers")\n            .RequireAuthorization()\n#        app.MapGroup("/api/v1/customers")\n            .WithTags("Customers")\n            .RequireAuthorization(AuthPolicies.AdminOnly)\n#Mcp.McpRouteParityTests.RealTree_EveryToolMirrorsARoute_AndAdmitsNoRoleItDenies#CommerceTools.ListCustomersAsync admits Worker, which ListCustomers denies
parity-first-route-only#kill#PARITY#foreach (var routeName in mirrored)#foreach (var routeName in mirrored.Take(1))#Mcp.McpRouteParityTests.ToolBreakingParity_IsAFinding#Assert.Contains() Failure
scope-unmatched-to-readonly#kill#TOOL_SURFACE#if (scopes.Count > 0 && (scopes.Count > 1 || (scopes[0] == AuthPolicies.FarmReadScope) != IsReadOnly(method)))#if (scopes.Count > 1)#Mcp.McpToolSurfaceTests.ToolMissingAGate_IsAGateFinding#Assert.Contains() Failure
write-tool-on-read-scope#kill#DAILY_TOOLS#    [Authorize(Policy = AuthPolicies.DailyEntriesWriteScope)]#    [Authorize(Policy = AuthPolicies.FarmReadScope)]#Mcp.McpToolSurfaceTests.RealTree_EveryToolCarriesARolePolicyAndAScopePolicy#a write tool requires exactly one write scope
write-scope-unused#kill#DAILY_TOOLS#    [Authorize(Policy = AuthPolicies.DailyEntriesWriteScope)]#    [Authorize(Policy = AuthPolicies.FarmReadScope)]#Mcp.McpRouteParityTests.RealTree_EveryOAuthScopeIsRequiredByATool#Collections differ
write-reply-minor-units#kill#DAILY_TOOLS#public sealed record RecordedDailyEntry(Guid DailyEntryId, Guid FlockId, string FlockName, DateOnly Date, bool Replayed);#public sealed record RecordedDailyEntry(Guid DailyEntryId, Guid FlockId, string FlockName, DateOnly Date, bool Replayed, long TotalMinorUnits = 0);#Mcp.McpToolSurfaceTests.RealTree_ToolRepliesCarryNoMinorUnits#RecordedDailyEntry.TotalMinorUnits
scope-use-method-only#kill#PARITY#m.GetCustomAttributes(inherit: true).Concat(m.DeclaringType!.GetCustomAttributes(inherit: true)).OfType<IAuthorizeData>()#m.GetCustomAttributes(inherit: true).OfType<IAuthorizeData>()#Mcp.McpRouteParityTests.ScopeDeclaredOnTheToolClass_CountsAsRequired#Collections differ
submit-scope-policy-wrong#kill#POLICIES#new OAuthScopeRequirement(OAuthScopes.SubmitDailyEntries)#new OAuthScopeRequirement(OAuthScopes.WriteDailyEntries)#Mcp.McpWriteToolsTests.EachScopeAndRole_ListsExactlyItsWriteTools#Collections differ
operations-scope-policy-wrong#kill#POLICIES#new OAuthScopeRequirement(OAuthScopes.WriteOperations)#new OAuthScopeRequirement(OAuthScopes.WriteDailyEntries)#Mcp.McpWriteToolsTests.EachScopeAndRole_ListsExactlyItsWriteTools#Collections differ
expenses-scope-policy-wrong#kill#POLICIES#new OAuthScopeRequirement(OAuthScopes.WriteExpenses)#new OAuthScopeRequirement(OAuthScopes.WriteOperations)#Mcp.McpWriteToolsTests.EachScopeAndRole_ListsExactlyItsWriteTools#Collections differ
submit-on-record-scope#kill#DAILY_TOOLS#    [Authorize(Policy = AuthPolicies.DailyEntriesSubmitScope)]#    [Authorize(Policy = AuthPolicies.DailyEntriesWriteScope)]#Mcp.McpRouteParityTests.RealTree_EveryOAuthScopeIsRequiredByATool#Collections differ
expense-on-operations-scope#kill#EXPENSE_TOOLS#    [Authorize(Policy = AuthPolicies.ExpensesWriteScope)]#    [Authorize(Policy = AuthPolicies.OperationsWriteScope)]#Mcp.McpWriteToolsTests.EachScopeAndRole_ListsExactlyItsWriteTools#Collections differ
expense-for-workers#kill#EXPENSE_TOOLS#    [Authorize(Policy = AuthPolicies.AdminOnly)]#    [Authorize(Policy = AuthPolicies.ProductionWrite)]#Mcp.McpRouteParityTests.RealTree_EveryToolMirrorsARoute_AndAdmitsNoRoleItDenies#which CreateExpense denies
mcp-outer-gate-two-scopes#kill#MCP#.AcceptOAuthTokens([.. OAuthScopes.All])#.AcceptOAuthTokens(OAuthScopes.ReadFarm, OAuthScopes.WriteDailyEntries)#Mcp.McpAuthorizationTests.TokenWithoutAnMcpScope_Gets403InsufficientScope#Strings differ
write-tool-two-write-scopes#kill#TOOL_SURFACE#if (scopes.Count > 0 && (scopes.Count > 1 || (scopes[0] == AuthPolicies.FarmReadScope) != IsReadOnly(method)))#if (scopes.Count > 0 && (scopes[0] == AuthPolicies.FarmReadScope) != IsReadOnly(method))#Mcp.McpToolSurfaceTests.ToolMissingAGate_IsAGateFinding#Assert.Contains() Failure
write-key-unstable#kill#MCP_WRITE#Sha256($"{call.UserId}:{idempotencyKey}")#Sha256($"{call.UserId}:{idempotencyKey}:{Guid.NewGuid()}")#Mcp.McpWriteToolsTests.Submit_ByFlockAndDate_Retried_MakesOneSetOfLots_AndANewKeyIsRefused#DailyEntry.NotDraft
write-key-shared-across-tools#kill#MCP_WRITE#Sha256($"mcp:tool:{tool}")#Sha256("mcp:tool")#Mcp.McpWriteToolsTests.TwoTools_SameCallerKey_DoNotCollide#Idempotency.KeyReused
feed-unaudited#kill#FEED_HANDLER#AuditActions.FeedUsageCreate, nameof(FeedUsage), usageId,#AuditActions.FeedUsageCreate, nameof(FeedUsage), item.Id,#Mcp.McpWriteToolsTests.FeedUsage_ByNames_DrainsStock_NeverEchoesTheNote_AndTheAuditRowNamesTheApp#Assert.Single() Failure
feed-reply-note#kill#INVENTORY_TOOLS#    string Unit, McpMoney EstimatedCost, string CorrectInApp, bool Replayed);#    string Unit, McpMoney EstimatedCost, string CorrectInApp, bool Replayed, string? Note = null);#Mcp.McpToolSurfaceTests.RealTree_ToolRepliesReturnOnlyReviewedText#Collections differ
names-include-inactive#kill#MCP_NAMES#var choices = all.Where(active).ToList();#var choices = all.Where(c => active(c) || !active(c)).ToList();#Mcp.McpWriteToolsTests.ItemNames_ResolveAmongActiveItems_AndASharedNameIsRefusedWithTheIds#Sub-string not found
money-rounded#kill#MCP_MONEY#if (scaled == decimal.Truncate(scaled))#if (scaled >= decimal.MinValue)#Mcp.McpWriteToolsTests.Purchase_TakesADecimalUnitCost_AndRefusesMoreDecimalsThanTheCurrencyHas#Assert.True() Failure
expense-currency-unchecked#kill#EXPENSE_TOOLS#if (stored.CurrencyCode != settings.CurrencyCode || stored.CurrencyMinorUnit != settings.CurrencyMinorUnit)#if (stored.CurrencyCode == "never")#Mcp.McpWriteToolsTests.Expense_WhenTheCurrencyChangesBeforeTheHandlersLock_IsRefused_AndNothingIsRecorded#Assert.True() Failure
purchase-currency-unchecked#kill#INVENTORY_TOOLS#if (settings is not null && (lot.UnitCost.CurrencyCode != settings.CurrencyCode#if (settings is not null && lot.UnitCost.CurrencyCode == "never" && (lot.UnitCost.CurrencyCode != settings.CurrencyCode#Mcp.McpWriteToolsTests.Purchase_WhenTheCurrencyChangesBeforeTheHandlersLock_IsRefused_AndNothingIsRecorded#Assert.True() Failure
partial-scope-unrequested#kill#CONSENT_SELECTION#if (!selected.IsSubsetOf(requested))#if (selected.Count < 0)#OAuthConsentTests.UnrequestedScope_IsRefused_BeforeTheProofIsSpent#Expected: BadRequest
partial-scope-role-blocked#kill#CONSENT_SELECTION#if (!selected.IsSubsetOf(usable))#if (selected.Count < 0)#OAuthConsentTests.RoleBlockedScope_IsRefused_BeforeTheProofIsSpent#Expected: BadRequest
partial-header-repeated-accepted#kill#CONSENT_SELECTION#if (header.Count != 1)#if (header.Count > 2)#OAuthConsentTests.RepeatedChoiceHeader_IsRefused#Expected: BadRequest
partial-malformed-cancels#kill#CONSENT_SELECTION#names = JsonSerializer.Deserialize<string?[]>(header[0]!);#names = header[0]!.StartsWith('[') ? JsonSerializer.Deserialize<string?[]>(header[0]!) : [];#OAuthConsentTests.MalformedChoice_IsRefused_BeforeTheProofIsSpent#Expected: BadRequest
partial-legacy-unfiltered#kill#CONSENT_SELECTION#return new ConsentSelection([.. requested.Where(usable.Contains).Order(StringComparer.Ordinal)]);#return new ConsentSelection([.. requested.Order(StringComparer.Ordinal)]);#OAuthConsentTests.ApprovalWithoutAChoice_GrantsTheRequestedScopesTheRoleCanUse#Collections differ
partial-usable-everything#kill#MCP#if (role.Length > 0 && (await authorization.AuthorizeAsync(user, resource: null, role)).Succeeded)#if (role.Length >= 0)#OAuthConsentTests.RoleBlockedScope_IsRefused_BeforeTheProofIsSpent#Expected: BadRequest
partial-usable-unreported#kill#ENDPOINT#                [.. requestedScopes.Where(usable.Contains)],#                [.. requestedScopes],#OAuthConsentTests.Payload_NamesTheUsableScopes_ForTheRole#Collections differ
partial-token-requested#kill#ENDPOINT#identity.SetScopes(grantedScopes);#identity.SetScopes(requestedScopes);#Mcp.McpPartialConsentTests.PartialConsent_ListsExactlyTheChosenTools#Collections differ
partial-authorization-requested#kill#ENDPOINT#AuthorizationTypes.Permanent, grantedScopes, token);#AuthorizationTypes.Permanent, requestedScopes, token);#OAuthConsentTests.Selection_StoresExactlyTheChosenScopes#Collections differ
partial-audit-requested#kill#ENDPOINT#scopes = grantedScopes, requested#scopes = requestedScopes, requested#OAuthConsentTests.Selection_AuditsTheChosenAndTheRequestedScopes#Values differ
partial-audit-request-dropped#kill#ENDPOINT#, requested = requestedScopes }#, requested = grantedScopes }#OAuthConsentTests.Selection_AuditsTheChosenAndTheRequestedScopes#Strings differ
partial-empty-not-cancelled#kill#ENDPOINT#if (grantedScopes.IsEmpty && (choice.Count > 0 || stepUpToken is not null))#if (grantedScopes.IsEmpty && choice.Count < 0)#OAuthConsentTests.EmptyChoice_Cancels_WithoutSpendingTheProof#an empty choice was not cancelled
partial-empty-after-switch#kill#ENDPOINT#        var choice = context.Request.Headers[ConsentScopesHeaderName];#        if ((await farm.GetSettingsAsync(ct))?.AllowConnectedApps != true) return Results.Forbid();\n        var choice = context.Request.Headers[ConsentScopesHeaderName];#OAuthConsentTests.EmptyChoice_Cancels_WhenTheFarmSwitchIsOff#Expected: OK
partial-empty-spends-proof#kill#ENDPOINT#        var choice = context.Request.Headers[ConsentScopesHeaderName];#        if (stepUpToken is not null) await access.ConsumeStepUpGrantAsync(tenant.AccountId, currentUser.UserId, stepUpToken, ct);\n        var choice = context.Request.Headers[ConsentScopesHeaderName];#OAuthConsentTests.EmptyChoice_Cancels_WithoutSpendingTheProof#Expected: OK
partial-validation-spends-proof#kill#ENDPOINT#        var choice = context.Request.Headers[ConsentScopesHeaderName];#        if (stepUpToken is not null) await access.ConsumeStepUpGrantAsync(tenant.AccountId, currentUser.UserId, stepUpToken, ct);\n        var choice = context.Request.Headers[ConsentScopesHeaderName];#OAuthConsentTests.UnrequestedScope_IsRefused_BeforeTheProofIsSpent#Expected: OK
partial-reuse-matches-request#kill#ENDPOINT#authorizationScopes.ToHashSet(StringComparer.Ordinal).SetEquals(grantedScopes)#authorizationScopes.ToHashSet(StringComparer.Ordinal).SetEquals(requestedScopes)#OAuthConsentTests.SameChoiceAgain_ReusesTheAuthorization_AndAuditsAReconnection#Collections differ
partial-reuse-allows-superset#kill#ENDPOINT#authorizationScopes.ToHashSet(StringComparer.Ordinal).SetEquals(grantedScopes)#grantedScopes.All(authorizationScopes.Contains)#OAuthConsentTests.NarrowerChoice_CreatesItsOwnAuthorization_AndKeepsTheWiderOne#Collections differ
partial-history-uses-union#kill#ENDPOINT#AlreadyApproved: requestedCovered,#AlreadyApproved: requestedScopes.All(allowed.Contains),#OAuthConsentTests.SeparateGrants_DoNotTogetherApproveTheRequest#two separate grants counted as one
partial-token-response-omits-scope#kill#SERVER#                server.AddEventHandler(ClientMetadataDocuments.Descriptor);#                server.AddEventHandler(ClientMetadataDocuments.Descriptor);\n                server.AddEventHandler<OpenIddictServerEvents.ApplyTokenResponseContext>(handler => handler.UseInlineHandler(context => { context.Response.Scope = null; return default; }).SetOrder(int.MinValue + 100_000));#OAuthConsentTests.TokenResponse_ScopesEqualTheSelection#the token response names no scope
EOF
)

LOG_DIR=$(mktemp -d -t oauth-mutants.XXXXXX)
echo "logs: $LOG_DIR"

run_tests() { # filter name -> TRX at $LOG_DIR/<name>/result.trx
  dotnet test "$TESTS" --no-build --filter "$1" \
    --logger "trx;LogFileName=result.trx" --results-directory "$LOG_DIR/$2" >"$LOG_DIR/$2.log" 2>&1
}

build() { # log
  dotnet build "$TESTS" >"$1" 2>&1
}

mutate() { # file find replace -> 0 when applied exactly once
  python3 - "$1" "$2" "$3" <<'PY'
import sys
path, find, replace = sys.argv[1], sys.argv[2].replace('\\n', '\n'), sys.argv[3].replace('\\n', '\n')
text = open(path, encoding='utf-8-sig').read()
if text.count(find) != 1:
    sys.exit(f"anchor found {text.count(find)} times in {path}")
open(path, 'w', encoding='utf-8').write(text.replace(find, replace))
PY
}

# Prints a verdict word for the named test in a TRX, then the reason.
verdict() { # trx test expect declared
  python3 - "$@" <<'PY'
import re, sys, xml.etree.ElementTree as ET
trx, test, expect, declared = sys.argv[1:5]
ns = '{http://microsoft.com/schemas/VisualStudio/TeamTest/2010}'
try:
    root = ET.parse(trx).getroot()
except (OSError, ET.ParseError) as error:
    print(f"INCONCLUSIVE no readable TRX ({error})"); sys.exit()
summary = root.find(f'{ns}ResultSummary')
if summary is None or summary.get('outcome') in ('Aborted', 'Error', 'Timeout'):
    print(f"INCONCLUSIVE run outcome {None if summary is None else summary.get('outcome')}"); sys.exit()
# A theory reports one result per case, named test(args); the mutant counts as caught
# when any case fails, and that case's message is the one judged.
results = [r for r in root.iter(f'{ns}UnitTestResult')
           if r.get('testName') == test or r.get('testName', '').startswith(test + '(')]
if not results:
    print(f"INCONCLUSIVE no result for {test}"); sys.exit()
if any(r.get('testName') == test for r in results) and len(results) != 1:
    print(f"INCONCLUSIVE expected one result for {test}, found {len(results)}"); sys.exit()
failed = [r for r in results if r.get('outcome') == 'Failed']
result = failed[0] if failed else next((r for r in results if r.get('outcome') != 'Passed'), results[0])
outcome = result.get('outcome')
error = result.find(f'{ns}Output/{ns}ErrorInfo/{ns}Message')
message = ''.join(error.itertext()) if error is not None else ''
first = (message.strip().splitlines() or [''])[0][:160]
if outcome == 'Passed':
    print('held, the test still passes' if expect == 'hold' else 'SURVIVED, the test still passes')
elif outcome != 'Failed':
    print(f"INCONCLUSIVE, test outcome {outcome}")
elif declared and declared in message:
    print(f"killed: {first}")
elif re.match(r'\s*[\w.`]+Exception\s*:', message) and not message.lstrip().startswith('Xunit.Sdk.'):
    print(f"INCONCLUSIVE, died on an exception, not an assertion: {first}")
elif expect == 'hold':
    print(f"WRONG, a hold mutant went red: {first}")
else:
    print(f"WRONG, failed without '{declared}': {first}")
PY
}

# Baseline and restore must show a clean test process, a completed TRX run and every
# test passed; a run that errored after reporting its results is not green.
suite_green() { # name -> 0 when green
  run_tests "$SUITE" "$1"
  python3 - "$LOG_DIR/$1/result.trx" "$SUITE_MIN" "$?" <<'PY'
import sys, xml.etree.ElementTree as ET
trx, minimum, status = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
ns = '{http://microsoft.com/schemas/VisualStudio/TeamTest/2010}'
try:
    summary = ET.parse(trx).getroot().find(f'{ns}ResultSummary')
except (OSError, ET.ParseError):
    print('no readable TRX'); sys.exit(1)
counters = summary.find(f'{ns}Counters').attrib
total, executed, passed = (int(counters[k]) for k in ('total', 'executed', 'passed'))
problems = [f'test process exited {status}'] if status else []
if summary.get('outcome') != 'Completed':
    problems.append(f"run outcome {summary.get('outcome')}")
if summary.find(f'{ns}RunInfos') is not None:
    problems.append('run-level errors recorded')
if total < minimum or executed != total or passed != total:
    problems.append(f'{passed} passed, {executed} executed, {total} total, {minimum} required')
print('; '.join(problems) or f'{passed}/{total} passed')
sys.exit(1 if problems else 0)
PY
}

FILES=("$MCP" "$FORBIDDEN" "$POLICIES" "$TOOL_SURFACE" "$FLOCK_TOOLS" "$STOCK_TOOLS" "$PAGE" "$FLOCK_ENDPOINTS" "$STOCK_ENDPOINTS" "$FLOCK_SCOPE" "$MOVEMENT_REPO" "$FLOCK_REPO" "$FLOCK_LOOKUP" "$DB_CONTEXT" "$TEXT_WALK" "$IDENTITY" "$TELEMETRY" "$SERVER" "$ENDPOINT" "$CONSENT_SELECTION" "$REGISTRATION" "$FETCHER" "$DOCUMENTS" "$IDEMPOTENCY" "$LIMITS" "$PURGE" "$SWEEP" "$WORKER" "$STAMP_MIGRATION" "$STAMP_CONFIG" "$VERIFIER" "$EPOCH" "$MUST_CHANGE" "$CONNECTED" "$PROVIDER" "$ME" "$ENDPOINT_GROUPS" "$ACCOUNT" "$ACCOUNT_ENDPOINTS" "$SWITCH_HANDLER" "$SWITCH_MIGRATION" "$COMMERCE_TOOLS" "$PAYMENT_REPO" "$PARITY" "$DAILY_TOOLS" "$INVENTORY_TOOLS" "$EXPENSE_TOOLS" "$MCP_WRITE" "$MCP_NAMES" "$MCP_MONEY" "$FEED_HANDLER")
restore() { git checkout -- "${FILES[@]}"; }

if ! git diff --quiet -- "${FILES[@]}"; then
  echo "refusing: mutated files have uncommitted changes, and restore would discard them" >&2
  exit 2
fi
trap restore EXIT

failures=0
build "$LOG_DIR/baseline-build.log" || { echo "baseline: build failed" >&2; exit 1; }
if summary=$(suite_green baseline); then echo "baseline: green, $summary"; else
  echo "baseline: NOT GREEN ($summary), so no mutant can prove anything ($LOG_DIR/baseline.log)" >&2; exit 1; fi

while IFS='#' read -r name expect file_key find replace test declared; do
  [[ -z "$name" ]] && continue
  # MUTANT_FILTER (a bash regex over mutant names) runs a subset; baseline and restore still run.
  [[ -n "${MUTANT_FILTER:-}" && ! "$name" =~ $MUTANT_FILTER ]] && continue
  file=${!file_key}
  if ! mutate "$file" "$find" "$replace" 2>"$LOG_DIR/$name-mutate.log"; then
    result="INCONCLUSIVE, the mutant did not apply ($LOG_DIR/$name-mutate.log)"
  elif ! build "$LOG_DIR/$name-build.log"; then
    result="INCONCLUSIVE, the mutant does not compile ($LOG_DIR/$name-build.log)"
  else
    run_tests "FullyQualifiedName=$TEST_NS.$test" "$name"
    result=$(verdict "$LOG_DIR/$name/result.trx" "$TEST_NS.$test" "$expect" "$declared")
  fi
  echo "$name: $result"
  case "$expect:${result%%[,:]*}" in
    kill:killed | hold:held) ;;
    *) failures=$((failures + 1)) ;;
  esac
  restore
done <<<"$MUTANTS"

build "$LOG_DIR/restore-build.log" || { echo "restore: build failed" >&2; exit 1; }
if summary=$(suite_green restore); then echo "restore: green, $summary"; else
  echo "restore: NOT GREEN ($summary, $LOG_DIR/restore.log)"; failures=$((failures + 1)); fi

echo "failures: $failures"
exit $((failures > 0))
