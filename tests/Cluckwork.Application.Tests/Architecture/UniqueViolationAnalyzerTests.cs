using Cluckwork.Analyzers;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp.Testing;
using Microsoft.CodeAnalysis.Testing;

namespace Cluckwork.Application.Tests.Architecture;

// CW1005 over a stub of Npgsql's two types. Each flagged shape marks the code the diagnostic lands on.
public sealed class UniqueViolationAnalyzerTests
{
    private const string Npgsql = """
        namespace Npgsql
        {
            public static class PostgresErrorCodes { public const string UniqueViolation = "23505"; }
            public class PostgresException : System.Data.Common.DbException
            {
                public override string SqlState => "";
                public string? ConstraintName => null;
            }
        }
        """;

    [Theory]
    [InlineData("Pattern", "bool M(System.Exception e) => e is Npgsql.PostgresException { SqlState: {|CW1005:Npgsql.PostgresErrorCodes.UniqueViolation|} };")]
    [InlineData("Comparison", "bool M(Npgsql.PostgresException p) => p.SqlState == {|CW1005:Npgsql.PostgresErrorCodes.UniqueViolation|};")]
    [InlineData("Literal", "bool M(Npgsql.PostgresException p) => p.SqlState == {|CW1005:\"23505\"|};")]
    [InlineData("LiteralPattern", "bool M(Npgsql.PostgresException p) => p is { SqlState: {|CW1005:\"23505\"|} };")]
    [InlineData("BaseException", "bool M(System.Data.Common.DbException d) => d.SqlState == {|CW1005:\"23505\"|};")]
    [InlineData("ConstantAlias", "const string Code = {|CW1005:Npgsql.PostgresErrorCodes.UniqueViolation|};")]
    [InlineData("CatchFilter", "void M(System.Action a) { try { a(); } catch (Npgsql.PostgresException p) when (p.SqlState == {|CW1005:Npgsql.PostgresErrorCodes.UniqueViolation|}) { } }")]
    [InlineData("NameInAnotherCatch", "void M(System.Action a) { try { a(); } catch (Npgsql.PostgresException p) when (p.SqlState == {|CW1005:Npgsql.PostgresErrorCodes.UniqueViolation|}) { } catch (Npgsql.PostgresException q) when (q.ConstraintName == \"IX\") { } }")]
    [InlineData("NameInALaterStatement", "bool M(Npgsql.PostgresException p) { var unique = p.SqlState == {|CW1005:Npgsql.PostgresErrorCodes.UniqueViolation|}; return unique && p.ConstraintName == \"IX\"; }")]
    [InlineData("NameInAnotherArm", "int M(Npgsql.PostgresException p) => p switch { { SqlState: {|CW1005:\"23505\"|} } => 1, { ConstraintName: \"IX\" } => 2, _ => 0 };")]
    public Task AUniqueViolationTest_WithoutItsConstraint_IsCW1005(string shape, string member) => Run(shape, member).RunAsync();

    [Theory]
    [InlineData("Pattern", "bool M(System.Exception e) => e is Npgsql.PostgresException { SqlState: Npgsql.PostgresErrorCodes.UniqueViolation, ConstraintName: \"IX\" };")]
    [InlineData("Comparison", "bool M(Npgsql.PostgresException p) => p.SqlState == \"23505\" && p.ConstraintName == \"IX\";")]
    [InlineData("CatchFilter", "void M(System.Action a) { try { a(); } catch (Npgsql.PostgresException p) when (p is { SqlState: Npgsql.PostgresErrorCodes.UniqueViolation, ConstraintName: \"IX\" }) { } }")]
    [InlineData("UnrelatedLiteral", "string M() => \"23505\";")]
    [InlineData("OtherCode", "bool M(Npgsql.PostgresException p) => p.SqlState == \"40001\";")]
    public Task AUniqueViolationTest_NamingItsConstraint_OrNoSuchTest_IsClean(string shape, string member) => Run(shape, member).RunAsync();

    private static CSharpAnalyzerTest<UniqueViolationAnalyzer, DefaultVerifier> Run(string shape, string member)
    {
        var test = new CSharpAnalyzerTest<UniqueViolationAnalyzer, DefaultVerifier>
        {
            // The running runtime's assemblies, so the test never downloads a reference pack.
            ReferenceAssemblies = new ReferenceAssemblies("net10.0"),
            TestCode = $"#nullable enable\n// {shape}\npublic sealed class C {{ {member} }}",
        };
        test.TestState.Sources.Add(("/Npgsql.cs", "#nullable enable\n" + Npgsql));
        test.SolutionTransforms.Add((solution, _) => solution.Projects.Aggregate(solution, (s, project) =>
            s.AddMetadataReferences(project.Id, RuntimeReferences.Value)));
        return test;
    }

    private static readonly Lazy<MetadataReference[]> RuntimeReferences = new(() =>
        ((string)AppContext.GetData("TRUSTED_PLATFORM_ASSEMBLIES")!).Split(Path.PathSeparator)
            .Where(path => Path.GetFileName(path) is "System.Private.CoreLib.dll" or "System.Runtime.dll" or "System.Data.Common.dll")
            .Select(path => (MetadataReference)MetadataReference.CreateFromFile(path))
            .ToArray());
}
