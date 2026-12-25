using Cluckwork.Infrastructure.SharedState;
using Microsoft.Extensions.DependencyInjection;

namespace Cluckwork.Api.IntegrationTests.SharedState;

public sealed class SharedStateRegistrationTests
{
    private static ServiceProvider Build(string? conn, bool failOnMalformed)
    {
        var services = new ServiceCollection();
        services.AddSingleton(TimeProvider.System);
        services.AddLogging();
        services.AddCluckworkSharedState(conn, "test-ns", failOnMalformed);
        return services.BuildServiceProvider();
    }

    [Fact]
    public void BlankConnectionString_RegistersInProcessImplementations()
    {
        using var sp = Build("", failOnMalformed: true);
        Assert.IsType<InProcessClaimOnceStore>(sp.GetRequiredService<IClaimOnceStore>());
        Assert.IsType<InProcessFixedWindowCounter>(sp.GetRequiredService<IFixedWindowCounter>());
        Assert.Equal("test-ns", sp.GetRequiredService<SharedStateNamespace>().Value);
    }

    [Fact]
    public void ConfiguredConnectionString_RegistersResilientDecorators()
    {
        // A well-formed endpoint. AbortOnConnectFail=false means resolving these
        // does NOT require a reachable Redis — the multiplexer connects lazily.
        using var sp = Build("localhost:6399", failOnMalformed: true);
        Assert.IsType<ResilientClaimOnceStore>(sp.GetRequiredService<IClaimOnceStore>());
        Assert.IsType<ResilientFixedWindowCounter>(sp.GetRequiredService<IFixedWindowCounter>());
        Assert.Equal("test-ns", sp.GetRequiredService<SharedStateNamespace>().Value);
    }

    [Fact]
    public void MalformedConnectionString_Serving_Throws()
    {
        var services = new ServiceCollection();
        services.AddSingleton(TimeProvider.System);
        services.AddLogging();
        // Options but no endpoint -> malformed.
        Assert.Throws<InvalidOperationException>(() =>
            services.AddCluckworkSharedState("abortConnect=false", "test-ns", failOnMalformed: true));
    }

    [Fact]
    public void MalformedConnectionString_OneShot_DegradesToInProcess()
    {
        using var sp = Build("abortConnect=false", failOnMalformed: false);
        Assert.IsType<InProcessClaimOnceStore>(sp.GetRequiredService<IClaimOnceStore>());
        Assert.Equal("test-ns", sp.GetRequiredService<SharedStateNamespace>().Value);
    }

    // ConfigurationOptions.Parse throws UriFormatException (a FormatException,
    // NOT an ArgumentException) for a malformed tunnel URI. IsWellFormed-
    // ConnectionString must treat it as malformed, so a one-shot verb degrades
    // to in-process instead of the exception escaping and crashing the verb
    // (#347). Reverting the catch to `catch (ArgumentException)` makes this
    // throw UriFormatException instead of returning in-process.
    [Fact]
    public void UriFormatMalformedConnectionString_OneShot_DegradesToInProcess()
    {
        using var sp = Build("redis:6379,tunnel=::::", failOnMalformed: false);
        Assert.IsType<InProcessClaimOnceStore>(sp.GetRequiredService<IClaimOnceStore>());
        Assert.Equal("test-ns", sp.GetRequiredService<SharedStateNamespace>().Value);
    }

    [Fact]
    public void UriFormatMalformedConnectionString_Serving_Throws()
    {
        var services = new ServiceCollection();
        services.AddSingleton(TimeProvider.System);
        services.AddLogging();
        Assert.Throws<InvalidOperationException>(() =>
            services.AddCluckworkSharedState("redis:6379,tunnel=::::", "test-ns", failOnMalformed: true));
    }
}
