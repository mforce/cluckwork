using Cluckwork.Application.Tests.Architecture;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;

namespace Cluckwork.Application.Tests.TenantBypass;

// #858 — IFarmDirectory reads every farm with the tenant filter off, and it is
// on Farm's contract, so the ledger guards let any adapter take it. This guard
// keeps the NAME of the directory, or of AccountRepository, out of every file
// except the operator verbs, the jobs and the directory's own and registration
// files. It does not follow calls: a forwarder in an allowed place would hand
// the directory to callers this walk never sees, which is why #858 P8 deleted
// AccountSlugLookup.ResolveAsync and each verb names the directory itself.
public sealed class FarmDirectoryCallerTests
{
    private static readonly string[] WatchedNames = ["IFarmDirectory", "AccountRepository"];

    private static readonly string[] AllowedFiles =
    [
        "src/Cluckwork.Application/Modules/Farm/Contracts/IFarmDirectory.cs",
        "src/Cluckwork.Infrastructure/Modules/Farm/Repositories/AccountRepository.cs",
        "src/Cluckwork.Api/Modules/Farm/FarmModuleServiceCollectionExtensions.cs",
    ];

    private static readonly string[] AllowedDirectories =
    [
        "src/Cluckwork.Api/Cli/",
        "src/Cluckwork.Infrastructure/Jobs/",
    ];

    [Fact]
    public void OnlyOperatorVerbsAndJobsNameTheFarmDirectory()
    {
        var repoRoot = GuardScanner.FindRepoRoot(AppContext.BaseDirectory)
            ?? throw new InvalidOperationException("repo root not found");
        var files = GuardScanner.EnumerateSourceFiles(Path.Combine(repoRoot, "src"));

        var namers = files
            .Select(file => Path.GetRelativePath(repoRoot, file).Replace('\\', '/'))
            .Where(relative => NamesWatchedType(CompatibilityExceptionScanner.ParseRealTree(Path.Combine(repoRoot, relative))))
            .ToList();

        var outside = namers
            .Where(relative => !AllowedFiles.Contains(relative)
                && !AllowedDirectories.Any(dir => relative.StartsWith(dir, StringComparison.Ordinal)))
            .ToList();
        Assert.True(outside.Count == 0,
            "These files name IFarmDirectory or AccountRepository outside the operator verbs and jobs. " +
            "The directory ignores the tenant filter, so a request path must not reach it:\n  " +
            string.Join("\n  ", outside));

        // The walk saw the real callers, so an empty result above is not vacuous.
        Assert.Contains("src/Cluckwork.Api/Cli/ListAccountsCliCommand.cs", namers);
        Assert.Contains("src/Cluckwork.Infrastructure/Jobs/DailyEntryLockSweep.cs", namers);
    }

    // The compiler builds `#if NET10_0_OR_GREATER` code, so the walk must parse it too.
    [Fact]
    public void ANameInsideAnActiveFrameworkConditional_IsSeen()
    {
        Assert.True(NamesWatchedType(CSharpSyntaxTree.ParseText("""
            class Endpoint
            {
            #if NET10_0_OR_GREATER
                void Leak(IFarmDirectory directory) { }
            #endif
            }
            """, ModuleLedgerScanner.ParseOptions)));
        Assert.False(NamesWatchedType(CSharpSyntaxTree.ParseText("class Endpoint { void Settings(IFarmModule farm) { } }", ModuleLedgerScanner.ParseOptions)));
    }

    private static bool NamesWatchedType(SyntaxTree tree) =>
        tree.GetRoot().DescendantNodes().OfType<IdentifierNameSyntax>()
            .Any(name => WatchedNames.Contains(name.Identifier.ValueText));
}
