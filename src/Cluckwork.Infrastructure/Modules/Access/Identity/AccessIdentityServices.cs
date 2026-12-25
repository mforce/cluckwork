using Cluckwork.Application.Modules.Access.Users;
using Microsoft.Extensions.DependencyInjection;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

public static class AccessIdentityServices
{
    public static void AddAccessIdentityServices(this IServiceCollection services)
    {
        services.AddSingleton<PasswordVerificationGate>();
        services.AddScoped<PasswordVerificationService>();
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
        services.AddScoped<ISessionAuthenticationService, SessionAuthenticationService>();
        services.AddScoped<IUserAdministrationService, UserAdministrationService>();
        services.AddScoped<IUserFactorManagementService, UserFactorManagementService>();
        services.AddScoped<IUserProfileService, UserProfileService>();
    }
}
