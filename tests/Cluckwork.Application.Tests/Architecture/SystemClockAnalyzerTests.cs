using Cluckwork.Analyzers;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp.Testing;
using Microsoft.CodeAnalysis.Testing;

namespace Cluckwork.Application.Tests.Architecture;

// CW1006 over a stub of the one exempt type. Each flagged shape marks the read the diagnostic lands on; the exempt
// type's own reads of every refused property are in every run and never flagged.
public sealed class SystemClockAnalyzerTests
{
    private const string SystemClock = """
        namespace Cluckwork.Infrastructure.Time
        {
            public sealed partial class SystemClock
            {
                public System.DateTime UtcNow => System.DateTime.UtcNow;
                public System.DateTime Local => System.DateTime.Now;
                public System.DateOnly Today => System.DateOnly.FromDateTime(System.DateTime.Today);
                public System.DateTimeOffset Offset => System.DateTimeOffset.UtcNow;
                public System.Func<System.DateTimeOffset> LocalOffset => () => System.DateTimeOffset.Now;
            }
        }
        """;

    [Theory]
    [InlineData("DateTimeNow", "System.DateTime M() => {|CW1006:System.DateTime.Now|};")]
    [InlineData("DateTimeUtcNow", "System.DateTime M() => {|CW1006:System.DateTime.UtcNow|};")]
    [InlineData("DateTimeToday", "System.DateTime M() => {|CW1006:System.DateTime.Today|};")]
    [InlineData("DateTimeOffsetNow", "System.DateTimeOffset M() => {|CW1006:System.DateTimeOffset.Now|};")]
    [InlineData("DateTimeOffsetUtcNow", "System.DateTimeOffset M() => {|CW1006:System.DateTimeOffset.UtcNow|};")]
    [InlineData("ChainedCall", "long M() => {|CW1006:System.DateTimeOffset.UtcNow|}.ToUnixTimeSeconds();")]
    [InlineData("FieldInitializer", "static readonly System.DateTime Started = {|CW1006:System.DateTime.UtcNow|};")]
    [InlineData("Lambda", "System.Func<System.DateTime> F = () => {|CW1006:System.DateTime.UtcNow|};")]
    [InlineData("ExpressionTree", "System.Linq.Expressions.Expression<System.Func<System.DateTimeOffset, bool>> E = at => at < {|CW1006:System.DateTimeOffset.UtcNow|};")]
    [InlineData("Nameof", "string M() => nameof({|CW1006:System.DateTime.UtcNow|});")]
    [InlineData("Alias", "using D = System.DateTimeOffset; public sealed class C { D M() => {|CW1006:D.UtcNow|}; }")]
    [InlineData("UsingStatic", "using static System.DateTime; public sealed class C { System.DateTime M() => {|CW1006:UtcNow|}; }")]
    [InlineData("ATypeNestedInTheExemptType", "namespace Cluckwork.Infrastructure.Time { public sealed partial class SystemClock { " +
        "private sealed class Inner { System.DateTime M() => {|CW1006:System.DateTime.UtcNow|}; } } }")]
    [InlineData("TheExemptNameInAnotherNamespace", "namespace Cluckwork.Infrastructure.Jobs { public sealed class SystemClock { " +
        "System.DateTime M() => {|CW1006:System.DateTime.UtcNow|}; } }")]
    public Task AClockRead_OutsideSystemClock_IsCW1006(string shape, string member) => Run(shape, member).RunAsync();

    [Fact]
    public Task ALookAlikeSystemClockInAnotherAssembly_IsNotExempt() => Run("LookAlike",
        "namespace Cluckwork.Infrastructure.Time { public sealed class SystemClock { " +
        "public System.DateTime UtcNow => {|CW1006:System.DateTime.UtcNow|}; } }",
        assembly: "Cluckwork.Api", withSystemClock: false).RunAsync();

    // Domain and Application cannot see SystemClock, and an attribute's argument has no containing type: neither
    // absence is a match for the exempt type.
    [Fact]
    public Task AnAttributeArgument_WhereSystemClockIsNotVisible_IsCW1006() => Run("Attributes",
        "using System; [assembly: System.Reflection.AssemblyDescription(nameof({|CW1006:DateTimeOffset.UtcNow|}))] " +
        "namespace N { [Obsolete(nameof({|CW1006:DateTime.UtcNow|}))] public sealed class D { } }",
        assembly: "Cluckwork.Domain", withSystemClock: false).RunAsync();

    [Theory]
    [InlineData("AnInjectedTimeProvider", "System.DateTimeOffset M(System.TimeProvider clock) => clock.GetUtcNow();")]
    [InlineData("AnotherTypesUtcNow", "interface IClock { System.DateTime UtcNow { get; } System.DateTime Now { get; } System.DateOnly Today { get; } } " +
        "object[] M(IClock clock) => [clock.UtcNow, clock.Now, clock.Today];")]
    [InlineData("OtherDateTimeMembers", "object[] M(System.DateTimeOffset at) => [at.UtcDateTime, at.Date, System.DateTime.UnixEpoch, System.DateTimeOffset.MinValue];")]
    public Task SystemClock_AndCodeThatReadsNoClock_AreClean(string shape, string member) => Run(shape, member).RunAsync();

    // The fixture compiles as the Cluckwork.Infrastructure assembly, where the real SystemClock lives.
    private static CSharpAnalyzerTest<SystemClockAnalyzer, DefaultVerifier> Run(
        string shape, string member, string assembly = "Cluckwork.Infrastructure", bool withSystemClock = true)
    {
        var wholeFile = member.StartsWith("namespace", StringComparison.Ordinal) || member.StartsWith("using", StringComparison.Ordinal);
        var test = new CSharpAnalyzerTest<SystemClockAnalyzer, DefaultVerifier>
        {
            // The running runtime's assemblies, so the test never downloads a reference pack.
            ReferenceAssemblies = new ReferenceAssemblies("net10.0"),
            TestCode = $"#nullable enable\n// {shape}\n{(wholeFile ? member : $"public sealed class C {{ {member} }}")}",
        };
        if (withSystemClock)
            test.TestState.Sources.Add(("/SystemClock.cs", SystemClock));
        test.SolutionTransforms.Add((solution, _) => solution.Projects.Aggregate(solution, (s, project) =>
            s.AddMetadataReferences(project.Id, RuntimeReferences.Value).WithProjectAssemblyName(project.Id, assembly)));
        return test;
    }

    private static readonly Lazy<MetadataReference[]> RuntimeReferences = new(() =>
        ((string)AppContext.GetData("TRUSTED_PLATFORM_ASSEMBLIES")!).Split(Path.PathSeparator)
            .Where(path => Path.GetFileName(path) is "System.Private.CoreLib.dll" or "System.Runtime.dll" or "System.Linq.Expressions.dll")
            .Select(path => (MetadataReference)MetadataReference.CreateFromFile(path))
            .ToArray());
}
