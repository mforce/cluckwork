using Cluckwork.Api.Hosting;
using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Api.Mcp;
using Cluckwork.Application.Common;
using Cluckwork.Application.Modules.EggOperations.Contracts;
using Cluckwork.Application.Modules.FlockManagement.Contracts;
using Cluckwork.Domain.Auditing;
using Cluckwork.Infrastructure.Modules.Access.Identity;
using Cluckwork.Infrastructure.Persistence;
using Cluckwork.Infrastructure.SharedState;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using OpenIddict.Abstractions;

namespace Cluckwork.Api.IntegrationTests.Mcp;

// #805 row 7b — a tool's data access stays in the request scope, judged over the real
// host's registrations. CW1004 lets a tool reach only module contracts and Platform
// types, so the walk roots at every registered contract as well as every tool: a tool
// added later inherits a contract graph already proven clean.
[Collection(IntegrationCollection.Name)]
public sealed class McpSecondaryScopeTests(CluckworkWebApplicationFactory factory)
{
    // Each factory below was read: it resolves from the provider it is handed, in the
    // same scope, and keeps no provider afterwards.
    private static readonly ReviewedFactory[] Reviewed =
    [
        new(typeof(Microsoft.Extensions.Logging.ILoggerFactory), typeof(Serilog.SerilogServiceCollectionExtensions),
            "wraps the host's singleton Serilog logger so session events retain their existing category"),
        new(typeof(ICurrentUser), typeof(CluckworkIdentityServiceCollectionExtensions),
            "forwards to the same scope's CurrentUserContext"),
        new(typeof(IClaimOnceStore), typeof(SharedStateRegistration),
            "builds the singleton store from singletons, in-process or Redis-backed"),
        new(typeof(IAsyncLease), typeof(SharedStateRegistration),
            "builds the singleton RedisLease from the singleton IConnectionMultiplexer and configured namespace"),
        new(typeof(DbContextOptions<AppDbContext>), typeof(EntityFrameworkServiceCollectionExtensions),
            "AddDbContext; its options delegate resolves TenantStampInterceptor from the same scope"),
        new(typeof(IOpenIddictTokenManager), typeof(OpenIddictEntityFrameworkCoreBuilder),
            "OpenIddict forwards to its typed token manager in the same scope"),
        new(typeof(IOpenIddictAuthorizationManager), typeof(OpenIddictEntityFrameworkCoreBuilder),
            "OpenIddict forwards to its typed authorization manager in the same scope"),
        // #1278: TwoFactorCredentials protects the authenticator key with it.
        new(typeof(Microsoft.AspNetCore.DataProtection.IDataProtectionProvider),
            typeof(DataProtectionServiceCollectionExtensions),
            "AddDataProtection builds the singleton provider from singletons (its options and the key ring). "
            + "The key ring's PersistKeysToDbContext repository opens its own scope, but reads only the "
            + "untenanted DataProtectionKeys table, never a farm's data"),
    ];

    private static readonly ReviewedRequestReader Bridge =
        new(typeof(McpCallContext), "reads RequestServices only to compare its TenantContext with the injected one");

    // Each type below was read: it uses the request only as listed and never touches
    // RequestServices.
    private static readonly ReviewedRequestReader[] ReviewedReaders =
    [
        Bridge,
        new(typeof(AuthSecurityEventLogger), "reads the caller's IP address for security-event log lines"),
    ];

    [Fact]
    public void RealHost_NoToolOrContractReachesASecondaryScope()
    {
        var tools = McpToolSurface.ToolTypes(typeof(McpCallContext).Assembly.GetTypes())
            .SelectMany(McpToolSurface.Injections)
            .ToArray();
        (string Name, string RedisConnectionString)[] shapes =
        [
            ("blank-redis", ""),
            ("redis-configured", "127.0.0.1:1"),
        ];

        var findings = new List<string>();
        var factoriesReached = new HashSet<ReviewedFactory>();
        var readersReached = new HashSet<ReviewedRequestReader>();

        foreach (var (shape, redisConnectionString) in shapes)
        {
            var report = WalkRealHost(tools, redisConnectionString);
            findings.AddRange(report.Findings.Select(f => $"[{shape}] {f}"));
            factoriesReached.UnionWith(report.FactoriesReached);
            readersReached.UnionWith(report.ReadersReached);
        }

        var failures = findings
            .Concat(Reviewed.Except(factoriesReached).Select(r => $"stale review: {r.Service.Name} by {r.RegisteredBy.Name}"))
            .Concat(ReviewedReaders.Except(readersReached).Select(r => $"stale review: {r.Consumer.Name} reads the request"))
            .ToList();
        Assert.True(failures.Count == 0, "secondary-scope walk failed:\n" + string.Join("\n", failures));
    }

    private SecondaryScopeReport WalkRealHost(
        IReadOnlyCollection<(string Root, Type Dependency)> tools,
        string redisConnectionString)
    {
        ServiceDescriptor[] services = [];
        using var host = factory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("SharedState:Redis:ConnectionString", redisConnectionString);
            builder.ConfigureTestServices(collection => services = collection.ToArray());
        });
        _ = host.Services;

        // The suffix rule ModuleContracts.OwnerOf applies for CW1004.
        var contracts = services
            .Where(d => !d.IsKeyedService && d.ServiceType.Namespace?.EndsWith(".Contracts", StringComparison.Ordinal) == true
                && d.ServiceType.Assembly.GetName().Name!.StartsWith("Cluckwork.", StringComparison.Ordinal))
            .Select(d => d.ServiceType).Distinct().ToList();
        Assert.Contains(typeof(IFlockModule), contracts);
        Assert.Contains(typeof(IDailyEntriesContract), contracts);
        Assert.Contains(typeof(IEggGradesContract), contracts);
        Assert.Contains(typeof(IEggStockContract), contracts);

        return SecondaryScopeWalk.Walk(services,
            contracts.Select(c => ("contract", c))
                .Concat(tools)
                .Append(("bridge", typeof(McpCallContext))),
            Reviewed, ReviewedReaders);
    }

    // The hazard on the real EF filters. A Worker is assigned one flock of two. A helper's
    // second scope, with the account copied in, reads both, because its FlockScope is
    // unresolved and so unrestricted; the bridge refuses to exist there.
    [Fact]
    public async Task SecondScope_WidensAWorkersFlocks_AndMcpCallContextRefusesIt()
    {
        var accountId = await factory.SeedAccountWithUserAsync($"mcp-{Guid.NewGuid():N}@test.local");
        var farmId = Guid.NewGuid();
        var assigned = await factory.SeedFlockAsync(accountId, farmId);
        var unassigned = await factory.SeedFlockAsync(accountId, farmId);

        using var request = factory.Services.CreateScope();
        var services = request.ServiceProvider;
        services.GetRequiredService<TenantContext>().Resolve(accountId);
        services.GetRequiredService<CurrentUserContext>()
            .Resolve(Guid.NewGuid(), "worker@test.local", ["Worker"], new ConnectedApp("client-805", "Field Assistant"));
        services.GetRequiredService<FlockScope>().Resolve(unrestricted: false, [assigned]);
        var accessor = services.GetRequiredService<IHttpContextAccessor>();
        accessor.HttpContext = new DefaultHttpContext { RequestServices = services };
        try
        {
            var call = services.GetRequiredService<McpCallContext>();
            var requestFlocks = await FlockIdsAsync(services);

            using var second = services.GetRequiredService<IServiceScopeFactory>().CreateScope();
            second.ServiceProvider.GetRequiredService<TenantContext>().Resolve(call.AccountId);
            var secondFlocks = await FlockIdsAsync(second.ServiceProvider);
            var refusal = Record.Exception(() => second.ServiceProvider.GetRequiredService<McpCallContext>());

            Assert.Equivalent(
                new
                {
                    Request = new[] { assigned },
                    Second = new[] { assigned, unassigned }.Order().ToArray(),
                    Refusal = "An MCP tool cannot run: the injected TenantContext is not the HTTP request's.",
                },
                new { Request = requestFlocks, Second = secondFlocks, Refusal = refusal?.Message },
                strict: true);
        }
        finally
        {
            accessor.HttpContext = null;
        }
    }

    // Mutation (a): a helper that takes IServiceScopeFactory.
    [Fact]
    public void HelperTakingTheScopeFactory_IsAFinding()
    {
        var services = BridgeServices();
        services.AddScoped<ScopeFactoryHelper>();

        var finding = Assert.Single(WalkTool<ScopeFactoryHelperTool>(services, []).Findings);
        Assert.EndsWith("ScopeFactoryHelper -> IServiceScopeFactory: opens a scope", finding);
    }

    // Mutation (b): the helper's constructor shows only a delegate, so a constructor walk
    // passes it; its factory registration is what the walk refuses.
    [Fact]
    public void HelperRegisteredThroughAFactoryDelegate_IsAFinding()
    {
        var services = BridgeServices();
        RegisterDelegateHelper(services);

        Assert.Empty(McpToolSurface.Findings([typeof(DelegateHelperTool)]));
        var finding = Assert.Single(WalkTool<DelegateHelperTool>(services, []).Findings);
        Assert.Contains("DelegateHelper: registered through a factory delegate", finding);
    }

    // Mutation (c): a Platform helper outside the MCP namespace takes IHttpContextAccessor
    // and opens a scope from RequestServices. The tool's constructor names no banned type.
    [Fact]
    public void HelperReadingRequestServices_IsAFinding()
    {
        var services = BridgeServices();
        services.AddScoped<RequestServicesHelper>();

        Assert.Empty(McpToolSurface.Findings([typeof(RequestServicesHelperTool)]));
        var finding = Assert.Single(WalkTool<RequestServicesHelperTool>(services, []).Findings);
        Assert.EndsWith("RequestServicesHelper -> IHttpContextAccessor: reaches HttpContext.RequestServices, " +
            "which can open a scope; review the consumer and add a ReviewedRequestReader row", finding);
    }

    // A reviewed reader row approves the consumer reading the request. It does not approve
    // what the reader is registered as, so a replaced accessor is still walked.
    [Fact]
    public void ReviewedConsumer_StillWalksAnAccessorThatOpensAScope()
    {
        var services = BridgeServices();
        services.AddSingleton<IHttpContextAccessor, ScopeOpeningAccessor>();

        var finding = Assert.Single(WalkTool<BridgeOnlyTool>(services, []).Findings);
        Assert.EndsWith("McpCallContext -> IHttpContextAccessor -> IServiceScopeFactory: opens a scope", finding);
    }

    [Fact]
    public void ReviewedConsumer_StillRefusesAnAccessorFromAnUnreviewedFactory()
    {
        var services = BridgeServices();
        services.AddSingleton<IHttpContextAccessor>(_ => new HttpContextAccessor());

        var finding = Assert.Single(WalkTool<BridgeOnlyTool>(services, []).Findings);
        Assert.Contains("McpCallContext -> IHttpContextAccessor: registered through a factory delegate", finding);
    }

    // A wrapper whose type argument reads the request counts as a reader; approving its
    // consumer must not skip the wrapper's own constructor or factory.
    [Theory]
    [InlineData(false, "Reader<IHttpContextAccessor> -> IServiceScopeFactory: opens a scope")]
    [InlineData(true, "Reader<IHttpContextAccessor>: registered through a factory delegate")]
    public void ReviewedConsumer_StillWalksAGenericReaderWrapper(bool byFactory, string expected)
    {
        var services = BridgeServices();
        services.AddScoped<WrapperConsumer>();
        if (byFactory)
            services.AddScoped(sp => new Reader<IHttpContextAccessor>(sp.GetRequiredService<IServiceScopeFactory>()));
        else
            services.AddScoped(typeof(Reader<>));

        var report = WalkTool<WrapperTool>(services, [], [Bridge, new(typeof(WrapperConsumer), "test")]);

        Assert.Contains(report.Findings, f => f.Contains(expected));
    }

    [Fact]
    public void ReviewedFactory_ExcusesOnlyTheTypeThatRegistersIt()
    {
        var services = BridgeServices();
        RegisterDelegateHelper(services);

        var here = new ReviewedFactory(typeof(DelegateHelper), typeof(McpSecondaryScopeTests), "test");
        var elsewhere = new ReviewedFactory(typeof(DelegateHelper), typeof(SharedStateRegistration), "test");

        Assert.Empty(WalkTool<DelegateHelperTool>(services, [here]).Findings);
        Assert.Single(WalkTool<DelegateHelperTool>(services, [elsewhere]).Findings);
    }

    [Fact]
    public void OptionalDependency_SkipsUnregisteredNullDefault_ButStillWalksRegisteredOrRequiredEdges()
    {
        var unregistered = BridgeServices();
        unregistered.AddScoped<OptionalConsumer>();
        Assert.Empty(WalkTool<OptionalConsumerTool>(unregistered, []).Findings);

        var registeredOpener = BridgeServices();
        registeredOpener.AddScoped<OptionalConsumer>();
        registeredOpener.AddSingleton<IOptionalDependency, ScopeOpeningOptionalDependency>();
        var openerFinding = Assert.Single(WalkTool<OptionalConsumerTool>(registeredOpener, []).Findings);
        Assert.EndsWith("OptionalConsumer -> IOptionalDependency -> IServiceScopeFactory: opens a scope", openerFinding);

        var registeredFactory = BridgeServices();
        registeredFactory.AddScoped<OptionalConsumer>();
        registeredFactory.AddSingleton<IOptionalDependency>(_ => new NoOpOptionalDependency());
        var factoryFinding = Assert.Single(WalkTool<OptionalConsumerTool>(registeredFactory, []).Findings);
        Assert.Contains("OptionalConsumer -> IOptionalDependency: registered through a factory delegate", factoryFinding);

        var optionalThenRequired = BridgeServices();
        optionalThenRequired.AddScoped<OptionalConsumer>();
        optionalThenRequired.AddScoped<RequiredConsumer>();
        var requiredFinding = Assert.Single(WalkTool<OptionalAndRequiredTool>(optionalThenRequired, []).Findings);
        Assert.EndsWith("RequiredConsumer -> IOptionalDependency: no registration, so the walk cannot see what it resolves to", requiredFinding);

        var optionalOpener = BridgeServices();
        optionalOpener.AddScoped<OptionalScopeFactoryConsumer>();
        var scopeFinding = Assert.Single(WalkTool<OptionalScopeFactoryTool>(optionalOpener, []).Findings);
        Assert.EndsWith("OptionalScopeFactoryConsumer -> IServiceScopeFactory: opens a scope", scopeFinding);
    }

    [Fact]
    public void OptionalDependency_FailsClosedForKeyedService_AndSkipsNonNullDefault()
    {
        var keyed = BridgeServices();
        keyed.AddScoped<OptionalKeyedConsumer>();
        keyed.AddKeyedSingleton<IOptionalDependency, ScopeOpeningOptionalDependency>("probe");
        var keyedFinding = Assert.Single(WalkTool<OptionalKeyedConsumerTool>(keyed, []).Findings);
        Assert.EndsWith("OptionalKeyedConsumer -> IOptionalDependency: no registration, so the walk cannot see what it resolves to", keyedFinding);

        var nonNullDefault = BridgeServices();
        nonNullDefault.AddScoped<OptionalNonNullDefaultConsumer>();
        Assert.Empty(WalkTool<OptionalNonNullDefaultTool>(nonNullDefault, []).Findings);
    }

    private static SecondaryScopeReport WalkTool<TTool>(
        IServiceCollection services, ReviewedFactory[] reviewed, ReviewedRequestReader[]? readers = null) =>
        SecondaryScopeWalk.Walk(services.ToArray(), McpToolSurface.Injections(typeof(TTool)), reviewed, readers ?? [Bridge]);

    private static async Task<Guid[]> FlockIdsAsync(IServiceProvider services) =>
        [.. (await services.GetRequiredService<AppDbContext>().Flocks.Select(f => f.Id).ToListAsync()).Order()];

    private static void RegisterDelegateHelper(IServiceCollection services) =>
        services.AddScoped(sp => new DelegateHelper(() => sp.CreateScope().ServiceProvider.GetRequiredService<FlockScope>()));

    private static ServiceCollection BridgeServices()
    {
        var services = new ServiceCollection();
        services.AddScoped<TenantContext>();
        services.AddScoped<CurrentUserContext>();
        services.AddScoped<FlockScope>();
        services.AddHttpContextAccessor();
        services.AddScoped<McpCallContext>();
        return services;
    }

    [AttributeUsage(AttributeTargets.Class)]
    private sealed class McpServerToolTypeAttribute : Attribute;

    [AttributeUsage(AttributeTargets.Method)]
    private sealed class McpServerToolAttribute : Attribute;

    private sealed class ScopeFactoryHelper(IServiceScopeFactory scopes)
    {
        public bool Unrestricted() => scopes.CreateScope().ServiceProvider.GetRequiredService<FlockScope>().IsUnrestricted;
    }

    // The second scope's FlockScope is unresolved, so it is unrestricted.
    private sealed class DelegateHelper(Func<FlockScope> flocks)
    {
        public bool Unrestricted() => flocks().IsUnrestricted;
    }

    private sealed class RequestServicesHelper(IHttpContextAccessor accessor)
    {
        public bool Unrestricted() =>
            accessor.HttpContext!.RequestServices.CreateScope().ServiceProvider.GetRequiredService<FlockScope>().IsUnrestricted;
    }

    [McpServerToolType]
    private sealed class RequestServicesHelperTool(McpCallContext call, RequestServicesHelper helper)
    {
        [McpServerTool]
        public string Read() => $"{call.UserId} {helper.Unrestricted()}";
    }

    private sealed class ScopeOpeningAccessor(IServiceScopeFactory scopes) : IHttpContextAccessor
    {
        public HttpContext? HttpContext { get; set; } = scopes.CreateScope().ServiceProvider.GetService<HttpContext>();
    }

    private sealed class Reader<T>(IServiceScopeFactory scopes)
    {
        public IServiceScope Open() => scopes.CreateScope();
    }

    private sealed class WrapperConsumer(Reader<IHttpContextAccessor> reader)
    {
        public IServiceScope Open() => reader.Open();
    }

    [McpServerToolType]
    private sealed class BridgeOnlyTool(McpCallContext call)
    {
        [McpServerTool]
        public string Read() => call.Email;
    }

    [McpServerToolType]
    private sealed class WrapperTool(McpCallContext call, WrapperConsumer consumer)
    {
        [McpServerTool]
        public string Read() => $"{call.UserId} {consumer.Open()}";
    }

    [McpServerToolType]
    private sealed class ScopeFactoryHelperTool(McpCallContext call, ScopeFactoryHelper helper)
    {
        [McpServerTool]
        public string Read() => $"{call.UserId} {helper.Unrestricted()}";
    }

    [McpServerToolType]
    private sealed class DelegateHelperTool(McpCallContext call, DelegateHelper helper)
    {
        [McpServerTool]
        public string Read() => $"{call.UserId} {helper.Unrestricted()}";
    }

    private interface IOptionalDependency;

    private sealed class NoOpOptionalDependency : IOptionalDependency;

    private sealed class ScopeOpeningOptionalDependency(IServiceScopeFactory scopes) : IOptionalDependency
    {
        public IServiceScope Open() => scopes.CreateScope();
    }

    private sealed class OptionalConsumer(IOptionalDependency? dependency = null)
    {
        public bool HasDependency => dependency is not null;
    }

    private sealed class RequiredConsumer(IOptionalDependency dependency)
    {
        public IOptionalDependency Dependency => dependency;
    }

    private sealed class OptionalScopeFactoryConsumer(IServiceScopeFactory? scopes = null)
    {
        public bool HasScopes => scopes is not null;
    }

    [McpServerToolType]
    private sealed class OptionalConsumerTool(McpCallContext call, OptionalConsumer consumer)
    {
        [McpServerTool]
        public string Read() => $"{call.UserId} {consumer.HasDependency}";
    }

    [McpServerToolType]
    private sealed class OptionalAndRequiredTool(McpCallContext call, OptionalConsumer optional, RequiredConsumer required)
    {
        [McpServerTool]
        public string Read() => $"{call.UserId} {optional.HasDependency} {required.Dependency}";
    }

    [McpServerToolType]
    private sealed class OptionalScopeFactoryTool(McpCallContext call, OptionalScopeFactoryConsumer consumer)
    {
        [McpServerTool]
        public string Read() => $"{call.UserId} {consumer.HasScopes}";
    }

    private enum OptionalMode
    {
        First,
        Second,
    }

    private sealed class OptionalKeyedConsumer([FromKeyedServices("probe")] IOptionalDependency? dependency = null)
    {
        public bool HasDependency => dependency is not null;
    }

    private sealed class OptionalNonNullDefaultConsumer(OptionalMode mode = OptionalMode.Second)
    {
        public OptionalMode Mode => mode;
    }

    [McpServerToolType]
    private sealed class OptionalKeyedConsumerTool(McpCallContext call, OptionalKeyedConsumer consumer)
    {
        [McpServerTool]
        public string Read() => $"{call.UserId} {consumer.HasDependency}";
    }

    [McpServerToolType]
    private sealed class OptionalNonNullDefaultTool(McpCallContext call, OptionalNonNullDefaultConsumer consumer)
    {
        [McpServerTool]
        public string Read() => $"{call.UserId} {consumer.Mode}";
    }
}
