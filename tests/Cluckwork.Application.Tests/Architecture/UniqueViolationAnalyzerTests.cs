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
        """;

    private const string Helper = """
        namespace Cluckwork.Infrastructure.Persistence
        {
            internal static partial class UniqueViolation
            {
                internal static bool IsOn(Microsoft.EntityFrameworkCore.DbUpdateException exception, string constraint) =>
                    exception.InnerException is Npgsql.PostgresException { SqlState: Npgsql.PostgresErrorCodes.UniqueViolation } violation
                    && violation.ConstraintName == constraint;
            }
        }
        """;

    private const string P = "Npgsql.PostgresException p";
    private const string E = "Microsoft.EntityFrameworkCore.DbUpdateException e";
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
    [InlineData("DirectCheckBesideAHelperCall", $"bool M({E}, {P}) => {IsOn}(e, \"IX\") || p.SqlState == {{|CW1005:{UV}|}};")]
    [InlineData("HelperWithANonConstantName", $"bool M({E}, string name) => {IsOn}(e, {{|CW1005:name|}});")]
    [InlineData("InterpolatedWithNoHoles", $"bool M({P}) => p.SqlState == {{|CW1005:$\"23505\"|}};")]
    [InlineData("InterpolatedWithAHole", $"bool M({P}) => p.SqlState == {{|CW1005:$\"235{{\"05\"}}\"|}};")]
    [InlineData("HelperWithAWhitespaceName", $"bool M({E}) => {IsOn}(e, {{|CW1005:\" \"|}});")]
    [InlineData("HelperWithAnEmptyName", $"bool M({E}) => {IsOn}(e, {{|CW1005:\"\"|}});")]
    [InlineData("ASecondOverloadIsNotExempt", "namespace Cluckwork.Infrastructure.Persistence { internal static partial class UniqueViolation { " +
        "internal static bool IsOn(Microsoft.EntityFrameworkCore.DbUpdateException e, string a, string b) => IsOn(e, {|CW1005:a|}) || IsOn(e, {|CW1005:b|}); " +
        "internal static bool IsOn(System.Exception e) => e is Npgsql.PostgresException { SqlState: {|CW1005:Npgsql.PostgresErrorCodes.UniqueViolation|} }; " +
        "internal static bool IsOn(Npgsql.PostgresException e, string c) => e.SqlState == {|CW1005:Npgsql.PostgresErrorCodes.UniqueViolation|} && e.ConstraintName == c; } " +
        "public sealed class D { bool M(Microsoft.EntityFrameworkCore.DbUpdateException e, string x) => UniqueViolation.IsOn(e, {|CW1005:x|}, \"B\"); } }")]
    public Task AUniqueViolationRead_OutsideTheHelper_IsCW1005(string shape, string member) => Run(shape, member).RunAsync();

    // The same helper declared in another assembly is a look-alike, not the helper: its own body is flagged.
    [Fact]
    public Task ALookAlikeHelperInAnotherAssembly_IsNotExempt() => Run("LookAlike",
        "namespace Cluckwork.Infrastructure.Persistence { internal static class UniqueViolation { " +
        "internal static bool IsOn(Microsoft.EntityFrameworkCore.DbUpdateException e, string c) => " +
        "e.InnerException is Npgsql.PostgresException { SqlState: {|CW1005:Npgsql.PostgresErrorCodes.UniqueViolation|} }; } }",
        assembly: "Cluckwork.Api", withHelper: false).RunAsync();

    [Theory]
    [InlineData("HelperCall", $"bool M({E}) => {IsOn}(e, \"IX_Accounts_Slug\");")]
    [InlineData("HelperCallInACatchFilter", $"bool M(System.Action a) {{ try {{ a(); return false; }} catch (Microsoft.EntityFrameworkCore.DbUpdateException e) when ({IsOn}(e, \"PK\")) {{ return true; }} }}")]
    [InlineData("HelperCallWithAConstName", $"const string Index = \"IX\"; bool M({E}) => {IsOn}(e, Index);")]
    [InlineData("Nameof", $"string M() => nameof({UV});")]
    [InlineData("UnrelatedLiteral", "string M() => \"23505\";")]
    [InlineData("ConstDeclarationOnly", "const string Code = \"23505\";")]
    [InlineData("OtherCode", $"bool M({P}) => p.SqlState == \"40001\";")]
    [InlineData("AnAttributeArgument", $"[System.Obsolete({UV})] public void N() {{ }}")]
    [InlineData("AnAttributeOnAMemberThatReadsSqlState", $"[System.Obsolete(\"23505\")] bool M({P}) => p.SqlState == \"40001\";")]
    [InlineData("AnAttributeOnAType", $"namespace N {{ [System.Obsolete({UV})] public sealed class D {{ }} }}")]
    public Task TheHelper_AndCodeThatReadsNoUniqueViolation_AreClean(string shape, string member) => Run(shape, member).RunAsync();

    // A member that starts with "namespace" is the whole file; anything else is a member of a class C. The fixture
    // compiles as the Cluckwork.Infrastructure assembly, where the real helper lives.
    private static CSharpAnalyzerTest<UniqueViolationAnalyzer, DefaultVerifier> Run(
        string shape, string member, string assembly = "Cluckwork.Infrastructure", bool withHelper = true)
    {
        var code = member.StartsWith("namespace", StringComparison.Ordinal) ? member : $"public sealed class C {{ {member} }}";
        var test = new CSharpAnalyzerTest<UniqueViolationAnalyzer, DefaultVerifier>
        {
            // The running runtime's assemblies, so the test never downloads a reference pack.
            ReferenceAssemblies = new ReferenceAssemblies("net10.0"),
            TestCode = $"#nullable enable\n// {shape}\n{code}",
        };
        test.TestState.Sources.Add(("/Stubs.cs", "#nullable enable\n" + Stubs + (withHelper ? "\n" + Helper : "")));
        test.SolutionTransforms.Add((solution, _) => solution.Projects.Aggregate(solution, (s, project) =>
            s.AddMetadataReferences(project.Id, RuntimeReferences.Value).WithProjectAssemblyName(project.Id, assembly)));
        return test;
    }

    private static readonly Lazy<MetadataReference[]> RuntimeReferences = new(() =>
        ((string)AppContext.GetData("TRUSTED_PLATFORM_ASSEMBLIES")!).Split(Path.PathSeparator)
            .Where(path => Path.GetFileName(path) is "System.Private.CoreLib.dll" or "System.Runtime.dll" or "System.Data.Common.dll")
            .Select(path => (MetadataReference)MetadataReference.CreateFromFile(path))
            .ToArray());
}
