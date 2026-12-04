using Cluckwork.Application.Modules.Access.Users;
using Microsoft.Extensions.DependencyInjection;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

public static class AccessIdentityServices
{
    public static void AddAccessIdentityServices(this IServiceCollection services)
    {
        services.AddScoped<FarmSignInLookup>();
        services.AddScoped<PasswordSignIn>();
        services.AddScoped<FactorSignIn>();
        services.AddScoped<SignInTransaction>();
        services.AddScoped<RefreshTokenRotation>();
        services.AddScoped<SessionLogout>();
        services.AddScoped<AccountUserEditor>();
        services.AddScoped<OwnerRoleChange>();
        services.AddScoped<OwnerEmailChange>();
        services.AddScoped<AccountUserActivation>();
        services.AddScoped<AdminPasswordReset>();
        services.AddScoped<ISessionAuthenticationService>(sp => new SessionAuthenticationService(
            sp.GetRequiredService<FarmSignInLookup>(),
            sp.GetRequiredService<PasswordSignIn>(),
            sp.GetRequiredService<FactorSignIn>(),
            sp.GetRequiredService<RefreshTokenRotation>(),
            sp.GetRequiredService<SessionLogout>()));
        services.AddScoped<IUserAdministrationService>(sp => new UserAdministrationService(
            sp.GetRequiredService<AccountUserEditor>(),
            sp.GetRequiredService<OwnerRoleChange>(),
            sp.GetRequiredService<OwnerEmailChange>(),
            sp.GetRequiredService<AccountUserActivation>(),
            sp.GetRequiredService<AdminPasswordReset>()));
        services.AddScoped<IUserFactorManagementService, UserFactorManagementService>();
        services.AddScoped<IUserProfileService, UserProfileService>();
    }
}
