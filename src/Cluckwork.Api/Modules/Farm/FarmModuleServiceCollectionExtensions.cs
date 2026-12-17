using Cluckwork.Api.Configuration;
using Cluckwork.Api.Modules.Farm.Accounts;
using Cluckwork.Application.Modules.Farm.Accounts;
using Cluckwork.Application.Modules.Farm.Contracts;
using Cluckwork.Infrastructure.Modules.Farm.Repositories;
using FluentValidation;
using Microsoft.Extensions.Options;

namespace Cluckwork.Api.Modules.Farm;

internal static class FarmModuleServiceCollectionExtensions
{
    public static IServiceCollection AddFarmModule(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddScoped<IAccountRepository, AccountRepository>();
        services.AddScoped<IFarmDirectory, AccountRepository>();
        services.AddScoped<IFarmProvisioning, FarmProvisioning>();
        services.AddScoped<
            ICurrencyBoundRowProbe,
            CurrencyBoundRowProbe>();
        services.AddScoped<
            IFarmLogoRepository,
            FarmLogoRepository>();
        services.AddScoped<IFarmStepperUnitPolicy, FarmStepperUnitPolicy>();
        services.AddScoped<
            IValidator<Cluckwork.Application.Modules.Farm.Contracts.UpdateFarmSettingsCommand>,
            Cluckwork.Application.Modules.Farm.Accounts.UpdateFarmSettings.UpdateFarmSettingsValidator>();
        services.AddScoped<
            Cluckwork.Application.Modules.Farm.Accounts.UpdateFarmSettings.UpdateFarmSettingsHandler>();
        services.AddScoped<
            IValidator<Cluckwork.Application.Modules.Farm.Contracts.SetConnectedAppsCommand>,
            Cluckwork.Application.Modules.Farm.Accounts.SetConnectedApps.SetConnectedAppsValidator>();
        services.AddScoped<
            Cluckwork.Application.Modules.Farm.Accounts.SetConnectedApps.SetConnectedAppsHandler>();
        services.AddScoped<
            Cluckwork.Application.Modules.Farm.Accounts.SetFarmLogo.SetFarmLogoHandler>();
        services.AddScoped<
            Cluckwork.Application.Modules.Farm.Accounts.RemoveFarmLogo.RemoveFarmLogoHandler>();
        services.AddScoped<
            Cluckwork.Application.Modules.Farm.Accounts.SetFarmBanner.SetFarmBannerHandler>();
        services.AddScoped<
            Cluckwork.Application.Modules.Farm.Accounts.RemoveFarmBanner.RemoveFarmBannerHandler>();
        services.AddScoped<
            IFarmModule,
            FarmModule>();

        services.AddOptions<FarmLogoOptions>()
            .Bind(configuration.GetSection(FarmLogoOptions.SectionName))
            .ValidateOnStart();
        services.AddSingleton<
            IValidateOptions<FarmLogoOptions>,
            FarmLogoOptionsValidator>();

        services.AddOptions<FarmBannerOptions>()
            .Bind(configuration.GetSection(FarmBannerOptions.SectionName))
            .ValidateOnStart();
        services.AddSingleton<
            IValidateOptions<FarmBannerOptions>,
            FarmBannerOptionsValidator>();

        return services;
    }
}
