using Cluckwork.Application.Modules.Farm.Accounts;
using Microsoft.Extensions.DependencyInjection;

namespace Cluckwork.Application.Tests.Accounts;

public sealed class CurrencyBoundRowProbeTests
{
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task ReversedRegistrationsProbeInPriorityOrderUntilFirstMatch(bool secondMatches)
    {
        var calls = new List<int>();
        var services = new ServiceCollection();
        services.AddSingleton<ICurrencyBoundRowSource>(new Source(30, false, calls));
        services.AddSingleton<ICurrencyBoundRowSource>(new Source(20, secondMatches, calls));
        services.AddSingleton<ICurrencyBoundRowSource>(new Source(10, false, calls));
        services.AddScoped<CurrencyBoundRowProbe>();
        using var provider = services.BuildServiceProvider();
        using var scope = provider.CreateScope();

        Assert.Equal(secondMatches, await scope.ServiceProvider.GetRequiredService<CurrencyBoundRowProbe>().AnyAsync());
        Assert.Equal(secondMatches ? new[] { 10, 20 } : new[] { 10, 20, 30 }, calls);
    }

    private sealed class Source(int order, bool matches, List<int> calls) : ICurrencyBoundRowSource
    {
        public int ProbeOrder => order;
        public Type EntityType => typeof(Source);

        public Task<bool> AnyAsync(CancellationToken ct)
        {
            calls.Add(ProbeOrder);
            return Task.FromResult(matches);
        }
    }
}
