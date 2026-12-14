using System.Collections.Immutable;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.Diagnostics;
using Microsoft.CodeAnalysis.Operations;

namespace Cluckwork.Analyzers;

// Only Cluckwork.Infrastructure.Time.SystemClock reads the machine's clock (#1592). Everything else takes IClock or
// TimeProvider, so a test can move time, or calls PostgresClock.UtcNow() inside an EF query, so the database's clock
// decides. Refused outside that type: a reference to DateTime.Now, UtcNow or Today, or to DateTimeOffset.Now or
// UtcNow. The property is bound by symbol, so an alias, a using static, a read inside an expression tree and a
// nameof are refused too. The exempt type is the one of that name in the Cluckwork.Infrastructure assembly; a
// same-named type elsewhere and a type nested in it are not exempt. Not followed: TimeProvider.System, reflection, a
// clock read inside a library, and Stopwatch or Environment.TickCount64, which measure intervals. Generated code and
// #line hidden spans are not analyzed. The rule runs in the projects that reference this analyzer: Domain,
// Application, Infrastructure and Api.
[DiagnosticAnalyzer(LanguageNames.CSharp)]
public sealed class SystemClockAnalyzer : DiagnosticAnalyzer
{
    private const string Exempt = "Cluckwork.Infrastructure.Time.SystemClock";
    private const string ExemptAssembly = "Cluckwork.Infrastructure";

    internal static readonly DiagnosticDescriptor DirectRead = new(
        "CW1006", "System clock referenced outside SystemClock",
        "{0}.{1} references the machine's clock; take IClock or TimeProvider, or call PostgresClock.UtcNow() inside an EF query",
        "Reliability", DiagnosticSeverity.Error, isEnabledByDefault: true);

    public override ImmutableArray<DiagnosticDescriptor> SupportedDiagnostics => [DirectRead];

    public override void Initialize(AnalysisContext context)
    {
        context.EnableConcurrentExecution();
        context.ConfigureGeneratedCodeAnalysis(GeneratedCodeAnalysisFlags.None);
        context.RegisterCompilationStartAction(start =>
        {
            var dateTimeOffset = start.Compilation.GetTypeByMetadataName("System.DateTimeOffset");
            var exempt = start.Compilation.GetTypesByMetadataName(Exempt)
                .FirstOrDefault(type => type.ContainingAssembly.Name == ExemptAssembly);
            start.RegisterOperationAction(c => Check(c, dateTimeOffset, exempt), OperationKind.PropertyReference);
        });
    }

    private static void Check(OperationAnalysisContext context, INamedTypeSymbol? dateTimeOffset, INamedTypeSymbol? exempt)
    {
        var property = ((IPropertyReferenceOperation)context.Operation).Property;
        var type = property.ContainingType;
        var isClock = type.SpecialType == SpecialType.System_DateTime
            ? property.Name is "Now" or "UtcNow" or "Today"
            : SymbolEqualityComparer.Default.Equals(type, dateTimeOffset) && property.Name is "Now" or "UtcNow";
        var inExempt = exempt is not null && SymbolEqualityComparer.Default.Equals(context.ContainingSymbol.ContainingType, exempt);
        if (isClock && !inExempt)
            context.ReportDiagnostic(Diagnostic.Create(DirectRead, context.Operation.Syntax.GetLocation(), type.Name, property.Name));
    }
}
