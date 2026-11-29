using Cluckwork.Analyzers;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp.Testing;
using Microsoft.CodeAnalysis.Testing;

namespace Cluckwork.Application.Tests.Architecture;

// CW1005 over stubs of Npgsql's two types, EF's DbUpdateException and the one helper. Each flagged shape marks the
// code the diagnostic lands on; the helper's own direct check is in every run and never flagged.
public sealed class UniqueViolationAnalyzerTests
{
    private const string Stubs = """
        namespace Npgsql
        {
            public static class PostgresErrorCodes { public const string UniqueViolation = "23505"; }
            public class PostgresException : System.Data.Common.DbException
            {
                public override string SqlState => "";
                public string? ConstraintName => null;
            }
        }
        namespace Microsoft.EntityFrameworkCore
        {
            public class DbUpdateException(string message, System.Exception inner) : System.Exception(message, inner);
        }
        namespace Cluckwork.Infrastructure.Persistence
        {
            internal static class UniqueViolation
            {
                internal static bool IsOn(System.Exception exception, string constraint) =>
                    exception is Microsoft.EntityFrameworkCore.DbUpdateException { InnerException: Npgsql.PostgresException { SqlState: Npgsql.PostgresErrorCodes.UniqueViolation } violation }
                    && violation.ConstraintName == constraint;
            }
        }
        """;

    private const string P = "Npgsql.PostgresException p";
    private const string UV = "Npgsql.PostgresErrorCodes.UniqueViolation";
    private const string IsOn = "Cluckwork.Infrastructure.Persistence.UniqueViolation.IsOn";

    [Theory]
    [InlineData("Pattern", $"bool M(System.Exception e) => e is Npgsql.PostgresException {{ SqlState: {{|CW1005:{UV}|}} }};")]
    [InlineData("PatternNamingTheConstraint", $"bool M({P}) => p is {{ SqlState: {{|CW1005:{UV}|}}, ConstraintName: \"IX\" }};")]
    [InlineData("Comparison", $"bool M({P}) => p.SqlState == {{|CW1005:{UV}|}};")]
    [InlineData("Literal", $"bool M({P}) => p.SqlState == {{|CW1005:\"23505\"|}};")]
    [InlineData("LiteralPattern", $"bool M({P}) => p is {{ SqlState: {{|CW1005:\"23505\"|}} }};")]
    [InlineData("BaseException", "bool M(System.Data.Common.DbException d) => d.SqlState == {|CW1005:\"23505\"|};")]
    [InlineData("Concatenation", $"bool M({P}) => p.SqlState == {{|CW1005:\"235\" + \"05\"|}};")]
    [InlineData("ErrorCodeAlias", $"const string Code = {{|CW1005:{UV}|}};")]
    [InlineData("ConstFieldAlias", $"const string Code = \"23505\"; bool M({P}) => p.SqlState == {{|CW1005:Code|}};")]
    [InlineData("ConstLocalAlias", $"bool M({P}) {{ const string code = {{|CW1005:\"23505\"|}}; return p.SqlState == {{|CW1005:code|}}; }}")]
    [InlineData("CatchFilter", $"void M(System.Action a) {{ try {{ a(); }} catch ({P}) when (p.SqlState == {{|CW1005:{UV}|}}) {{ }} }}")]
    [InlineData("SwitchStatementLiteral", $"int M({P}) {{ switch (p.SqlState) {{ case {{|CW1005:\"23505\"|}}: return 1; default: return 0; }} }}")]
    [InlineData("SwitchExpressionLiteral", $"int M({P}) => p.SqlState switch {{ {{|CW1005:\"23505\"|}} => 1, _ => 0 }};")]
    [InlineData("DirectCheckBesideAHelperCall", $"bool M(System.Exception e, {P}) => {IsOn}(e, \"IX\") || p.SqlState == {{|CW1005:{UV}|}};")]
    [InlineData("HelperWithANonConstantName", $"bool M(System.Exception e, string name) => {IsOn}(e, {{|CW1005:name|}});")]
    [InlineData("HelperWithAnEmptyName", $"bool M(System.Exception e) => {IsOn}(e, {{|CW1005:\"\"|}});")]
    public Task AUniqueViolationRead_OutsideTheHelper_IsCW1005(string shape, string member) => Run(shape, member).RunAsync();

    [Theory]
    [InlineData("HelperCall", $"bool M(System.Exception e) => {IsOn}(e, \"IX_Accounts_Slug\");")]
    [InlineData("HelperCallInACatchFilter", $"bool M(System.Action a) {{ try {{ a(); return false; }} catch (System.Exception e) when ({IsOn}(e, \"PK\")) {{ return true; }} }}")]
    [InlineData("HelperCallWithAConstName", $"const string Index = \"IX\"; bool M(System.Exception e) => {IsOn}(e, Index);")]
    [InlineData("Nameof", $"string M() => nameof({UV});")]
    [InlineData("UnrelatedLiteral", "string M() => \"23505\";")]
    [InlineData("ConstDeclarationOnly", "const string Code = \"23505\";")]
    [InlineData("OtherCode", $"bool M({P}) => p.SqlState == \"40001\";")]
    public Task TheHelper_AndCodeThatReadsNoUniqueViolation_AreClean(string shape, string member) => Run(shape, member).RunAsync();

    private static CSharpAnalyzerTest<UniqueViolationAnalyzer, DefaultVerifier> Run(string shape, string member)
    {
        var test = new CSharpAnalyzerTest<UniqueViolationAnalyzer, DefaultVerifier>
        {
            // The running runtime's assemblies, so the test never downloads a reference pack.
            ReferenceAssemblies = new ReferenceAssemblies("net10.0"),
            TestCode = $"#nullable enable\n// {shape}\npublic sealed class C {{ {member} }}",
        };
        test.TestState.Sources.Add(("/Stubs.cs", "#nullable enable\n" + Stubs));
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
