using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Access.Users;
using Cluckwork.Application.Modules.Access.Users.CreateUser;
using Cluckwork.Application.Modules.Access.Users.SetLanguage;
using Cluckwork.Application.Modules.Access.Users.SetStepperUnit;
using Cluckwork.Infrastructure.Modules.Access.Identity;
using Cluckwork.Infrastructure.Modules.Access.OAuth;
using Cluckwork.Infrastructure.OAuth;
using Cluckwork.Infrastructure.Modules.Access.Repositories;
using System.Security.Cryptography;
using Cluckwork.Api.Configuration;
using Cluckwork.Api.Mcp;
using Cluckwork.Api.Middleware;
using Cluckwork.Api.Modules.Access.OAuth;
using Cluckwork.Application.Common;
using Cluckwork.Infrastructure.Persistence;
using FluentValidation;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Identity;
using Microsoft.IdentityModel.Tokens;
using ModelContextProtocol.AspNetCore.Authentication;

namespace Cluckwork.Api.Hosting;

internal static class CluckworkIdentityServiceCollectionExtensions
{
    private const string BearerSelectorScheme = "Cluckwork.Bearer";

    // role is OneShot for the operator verbs. Nothing here issues or validates a
    // token for them — see the key guard below, which is serving-only for that
    // reason and would otherwise be a fresh instance of the #331 class this file
    // now has to avoid (#347/#510).
    public static CluckworkIdentityRegistration AddCluckworkIdentity(
        this IServiceCollection services,
        IConfiguration configuration,
        IHostEnvironment environment,
        ProcessRole role = ProcessRole.Serving)
    {
        services.AddScoped<CurrentUserContext>();
        services.AddScoped<ICurrentUser>(sp =>
            sp.GetRequiredService<CurrentUserContext>());
        // #805 — a plain type registration, never a factory, so the secondary-scope
        // walk sees its dependencies.
        services.AddScoped<McpCallContext>();

        // #273 — IdentityProvider resolves the caller's IP for the security-event
        // log lines (login failed, lockout, refresh replay/revocation-failed) via
        // this. The built-in accessor, not a bespoke ambient-context type: it is
        // the framework's own answer to "read the current request from a scoped
        // service that isn't itself in the request pipeline."
        services.AddHttpContextAccessor();

        // #532 — BEFORE AddIdentityCore, and that order is the entire mechanism.
        // AddIdentityCore registers the stock UserValidator<ApplicationUser> with
        // TryAddScoped, so ours being present first makes that call a no-op.
        // Register it after instead and BOTH run: UserManager executes every
        // registered IUserValidator, and the stock one's GLOBAL FindByNameAsync
        // then rejects the second farm's copy of an email as DuplicateUserName
        // before Postgres ever evaluates the composite index — with nothing in
        // any log naming the cause. AccountScopedUserValidatorRegistrationTests
        // asserts the COUNT, not just the type, because a type-only assertion
        // passes with two validators registered.
        // #532 — the single place a user is resolved by an ambiguous identifier.
        // Internal implementation, public port, registered through the
        // Infrastructure extension like PersistentStepUpGrantRegistry.
        services.AddAccountUserDirectory();
        services.AddAccountScopedUserValidator();

        services
            .AddIdentityCore<ApplicationUser>(options =>
            {
                options.Password.RequiredLength = 12;
                options.Lockout.MaxFailedAccessAttempts = 5;
                options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(15);
                // #532 — makes AccountScopedUserValidator's email branch live.
                // Stock Identity reads this option only inside the validator we
                // just displaced, so setting it without the replacement would
                // do nothing at all.
                options.User.RequireUniqueEmail = true;
            })
            .AddRoles<ApplicationRole>()
            .AddEntityFrameworkStores<AppDbContext>()
            .AddDefaultTokenProviders();

        services.Configure<JwtOptions>(
            configuration.GetSection(JwtOptions.SectionName));
        var jwtPublicKeyPem = IdentityBootGuards.EnsureUsablePublicKey(configuration, role);

        services
            .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
            .AddJwtBearer(options =>
            {
                var rsa = RSA.Create();
                // Still imported here because RSA is not thread-safe and this
                // instance is the one the options hold; the boot-time import
                // above is what decides whether the key is usable at all.
                rsa.ImportFromPem(jwtPublicKeyPem);

                options.MapInboundClaims = false;
                options.TokenValidationParameters = new TokenValidationParameters
                {
                    ValidateIssuer = true,
                    ValidIssuer = configuration["Jwt:Issuer"],
                    ValidateAudience = true,
                    ValidAudience = configuration["Jwt:Audience"],
                    ValidateLifetime = true,
                    ValidateIssuerSigningKey = true,
                    IssuerSigningKey = new RsaSecurityKey(rsa),
                    ClockSkew = TimeSpan.FromSeconds(30),
                    RoleClaimType = "role"
                };
            });

        services.AddAuthorization(options => options.AddCluckworkPolicies());

        services.AddSingleton<
            Microsoft.AspNetCore.Authorization.IAuthorizationMiddlewareResultHandler,
            ForbiddenProblemResultHandler>();

        // #273 codex review (P1b) — shared LoginFailed/AccountLockedOut emitter
        // for every password oracle (LoginAsync AND StepUpGrantService.IssueAsync).
        // Scoped like the two services that consume it below.
        services.AddScoped<AuthSecurityEventLogger>();
        services.AddScoped<UserSessionControl>();
        services.AddScoped<IIdentityProvider, IdentityProvider>();
        // #364/#857 — Scoped, like the AppDbContext it reads through.
        services.AddScoped<ICredentialEpochVerifier, CredentialEpochVerifier>();
        // #857 — Scoped, like the AppDbContext and handlers they forward to.
        services.AddScoped<IAccessModule, AccessModule>();
        services.AddScoped<ConnectedApps>();
        services.AddScoped<IAccessLookup, AccessLookup>();
        // Break-glass recovery must remain available in Production.
        services.AddScoped<AdminRecoveryService>();
        // #532 — no CLI or HTTP surface yet; #534's operator verbs resolve it.
        services.AddScoped<AccountSuspensionService>();
        // #732 — the rename verb. Same always-available-in-Production posture: it has to
        // work against a real database, and it is not environment-gated.
        services.AddScoped<AccountRenameService>();
        // #283 — first-run admin provisioning (`bootstrap-admin`), same
        // always-available-in-Production posture as break-glass recovery: a
        // real deploy's first login depends on it.
        services.AddScoped<FirstRunAdminService>();
        services.AddScoped<AccountProvisioner>();
        services.AddScoped<IAccessOperations, AccessOperations>();
        services.AddScoped<IAccessAccountLifecycle, AccessAccountLifecycle>();
        services.AddScoped<IRefreshTokenPurge, RefreshTokenPurge>();
        // #283 follow-up — first-run discoverability for the SPA login page.
        // The latch is a SINGLETON (one observation serves every later request
        // process-wide, so the failed-sign-in path stops touching the database
        // once the DEFAULT ACCOUNT has an Owner — that account specifically,
        // never any Owner anywhere); the service is scoped because it resolves
        // AppDbContext.
        services.AddSingleton<FirstRunProvisioningLatch>();
        services.AddScoped<FirstRunStatusService>();
        services.AddScoped<IJwtTokenService, JwtTokenService>();

        // #338 — the registry is now SCOPED: it holds no in-process state (replay
        // lives in IClaimOnceStore, the logout epoch in ApplicationUser), so it
        // just reaches the scoped AppDbContext directly. Registered via an
        // Infrastructure extension because the concrete type is internal.
        services.AddPersistentStepUpGrantRegistry();
        services.AddStepUpAndPasswordChange();
        // #1274 — the one owner of two-factor state; internal, so registered
        // through its Infrastructure extension like the registry above.
        services.AddTwoFactorCredentials();
        // Only refresh reads the cap, so the check is serving-only, like the key
        // guard below: a one-shot verb never reads the section (#331).
        services.AddOptions<EnrolledSessionOptions>().Bind(configuration.GetSection(EnrolledSessionOptions.SectionName));
        // #1281 — only the serving host reads the grace and the switch, so
        // their checks are serving-only too, like the session cap above.
        services.AddOptions<OwnerGraceOptions>().Bind(configuration.GetSection(OwnerGraceOptions.SectionName));
        if (role is ProcessRole.Serving)
        {
            IdentityBootGuards.CheckSessionOptions(configuration);
        }

        services.AddCluckworkPasskeys(configuration, environment, role);

        AddUserFeatures(services);

        var oauthIssuer = IdentityBootGuards.OAuthIssuer(configuration, environment, role);
        if (oauthIssuer is not null)
        {
            services.AddAccessOAuthServer(oauthIssuer, allowPlainHttp: environment.IsDevelopment(),
                new ClientMetadataOptions(
                    configuration.GetValue("OAuth:ClientMetadata:Enabled", true),
                    configuration.GetSection("OAuth:ClientMetadata:PrivateHosts").Get<string[]>()?.ToHashSet(StringComparer.OrdinalIgnoreCase)));
            // #796 — one handler per endpoint: OpenIddict validation where the endpoint
            // opted in through AcceptOAuthTokens, the session JWT scheme everywhere else.
            // Neither token is ever handed to the other's handler. #806 — the OAuth side
            // is the MCP scheme, which authenticates through OpenIddict validation.
            var authentication = services.AddAuthentication(options => options.DefaultScheme = BearerSelectorScheme)
                .AddPolicyScheme(BearerSelectorScheme, displayName: null, options =>
                    options.ForwardDefaultSelector = context =>
                        OAuthEndpoints.AcceptsOAuthTokens(context.GetEndpoint())
                            ? McpAuthenticationDefaults.AuthenticationScheme
                            : JwtBearerDefaults.AuthenticationScheme);
            services.AddCluckworkMcp(authentication, oauthIssuer);
        }

        return new(oauthIssuer);
    }

    private static void AddUserFeatures(IServiceCollection services)
    {
        services.AddScoped<
            IUserRoleAssignmentRepository,
            UserRoleAssignmentRepository>();
        services.AddScoped<IValidator<CreateUserCommand>, CreateUserValidator>();
        services.AddScoped<
            IValidator<Cluckwork.Application.Modules.Access.Contracts.UpdateUserCommand>,
            Cluckwork.Application.Modules.Access.Users.UpdateUser.UpdateUserValidator>();
        services.AddScoped<
            IValidator<Cluckwork.Application.Modules.Access.Contracts.SetUserPasswordCommand>,
            Cluckwork.Application.Modules.Access.Users.SetUserPassword.SetUserPasswordValidator>();
        services.AddScoped<
            IValidator<Cluckwork.Application.Modules.Access.Contracts.ChangeOwnPasswordCommand>,
            Cluckwork.Application.Modules.Access.Users.ChangeOwnPassword.ChangeOwnPasswordValidator>();
        services.AddScoped<
            IValidator<Cluckwork.Application.Modules.Access.Contracts.ChangeUserRoleCommand>,
            Cluckwork.Application.Modules.Access.Users.ChangeUserRole.ChangeUserRoleValidator>();
        services.AddScoped<
            IValidator<Cluckwork.Application.Modules.Access.Contracts.ChangeUserEmailCommand>,
            Cluckwork.Application.Modules.Access.Users.ChangeUserEmail.ChangeUserEmailValidator>();
        // #356 — disable carries an optional reason; enable carries no body at
        // all and therefore has no validator.
        services.AddScoped<
            IValidator<Cluckwork.Application.Modules.Access.Contracts.DisableUserCommand>,
            Cluckwork.Application.Modules.Access.Users.DisableUser.DisableUserValidator>();
        services.AddScoped<IValidator<SetLanguageCommand>, SetLanguageValidator>();
        services.AddScoped<IValidator<SetStepperUnitCommand>, SetStepperUnitValidator>();
        services.AddScoped<CreateUserHandler>();
        services.AddScoped<
            Cluckwork.Application.Modules.Access.Users.UpdateUser.UpdateUserHandler>();
        services.AddScoped<
            Cluckwork.Application.Modules.Access.Users.SetUserPassword.SetUserPasswordHandler>();
        services.AddScoped<
            Cluckwork.Application.Modules.Access.Users.ChangeOwnPassword.ChangeOwnPasswordHandler>();
        services.AddScoped<
            Cluckwork.Application.Modules.Access.Users.ChangeUserRole.ChangeUserRoleHandler>();
        services.AddScoped<
            Cluckwork.Application.Modules.Access.Users.ChangeUserEmail.ChangeUserEmailHandler>();
        services.AddScoped<
            Cluckwork.Application.Modules.Access.Users.DisableUser.DisableUserHandler>();
        services.AddScoped<
            Cluckwork.Application.Modules.Access.Users.EnableUser.EnableUserHandler>();
        services.AddScoped<
            Cluckwork.Application.Modules.Access.Users.ResetUserTwoFactor.ResetUserTwoFactorHandler>();
        services.AddScoped<
            Cluckwork.Application.Modules.Access.Users.RemoveUserPasskeys.RemoveUserPasskeysHandler>();
        services.AddScoped<SetLanguageHandler>();
        services.AddScoped<SetStepperUnitHandler>();
        services.AddScoped<
            Cluckwork.Application.Modules.Access.Users.AssignFlock.AssignFlockHandler>();
        services.AddScoped<
            Cluckwork.Application.Modules.Access.Users.AssignFlock.UnassignFlockHandler>();
    }
}

internal sealed record CluckworkIdentityRegistration(Uri? OAuthIssuer);
