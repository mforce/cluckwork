using Cluckwork.Infrastructure.Modules.Access.Identity;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace Cluckwork.Api.IntegrationTests.Infrastructure;

internal static class AccessIdentityDependencyProbe
{
    internal static void Replace(IServiceCollection services, Action onResolve)
    {
        var before = services.ToHashSet();
        services.AddAccessIdentityServices();
        var added = services.Except(before).ToArray();
        Assert.True(added.Length >= 15, $"Expected at least 15 Access identity registrations, found {added.Length}.");

        foreach (var descriptor in added)
        {
            services.RemoveAll(descriptor.ServiceType);
            services.Add(new ServiceDescriptor(descriptor.ServiceType, _ =>
            {
                onResolve();
                throw new InvalidOperationException($"{descriptor.ServiceType.Name} must not be constructed");
            }, descriptor.Lifetime));
        }
    }
}
