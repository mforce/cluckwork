using Cluckwork.Analyzers;
using Microsoft.AspNetCore.Identity;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp.Testing;
using Microsoft.CodeAnalysis.Testing;

namespace Cluckwork.Application.Tests.Architecture;

// CW1007 over a stub of the one exempt type. Each flagged shape marks the call
// or method reference the diagnostic lands on; the exempt type's own uses of
// both APIs are in every run and never flagged.
public sealed class PasswordVerificationAnalyzerTests
{
    private const string IdentityStub = """
        namespace Cluckwork.Infrastructure.Modules.Access.Identity
        {
            public sealed class AppUser { }

            public sealed partial class PasswordVerificationService
            {
                public System.Threading.Tasks.Task<bool> Check(
                    Microsoft.AspNetCore.Identity.UserManager<AppUser> users, AppUser user, string password) =>
                    users.CheckPasswordAsync(user, password);

                public Microsoft.AspNetCore.Identity.PasswordVerificationResult Verify(
                    Microsoft.AspNetCore.Identity.IPasswordHasher<AppUser> hasher, AppUser user, string hash, string password) =>
                    hasher.VerifyHashedPassword(user, hash, password);

                public System.Func<AppUser, string, string, Microsoft.AspNetCore.Identity.PasswordVerificationResult> Lambda(
                    Microsoft.AspNetCore.Identity.PasswordHasher<AppUser> hasher) =>
                    (u, h, p) => hasher.VerifyHashedPassword(u, h, p);
            }
        }
        """;

    [Theory]
    [InlineData("UserManagerCheckPasswordDirect",
        "System.Threading.Tasks.Task<bool> M(Microsoft.AspNetCore.Identity.UserManager<Cluckwork.Infrastructure.Modules.Access.Identity.AppUser> um, Cluckwork.Infrastructure.Modules.Access.Identity.AppUser u, string p) => {|CW1007:um.CheckPasswordAsync(u, p)|};")]
    [InlineData("UserManagerCheckPasswordGeneric",
        "System.Threading.Tasks.Task<bool> M<T>(Microsoft.AspNetCore.Identity.UserManager<T> um, T u, string p) where T : class => {|CW1007:um.CheckPasswordAsync(u, p)|};")]
    [InlineData("UserManagerCheckPasswordMethodGroup",
        "System.Func<Cluckwork.Infrastructure.Modules.Access.Identity.AppUser, string, System.Threading.Tasks.Task<bool>> M(Microsoft.AspNetCore.Identity.UserManager<Cluckwork.Infrastructure.Modules.Access.Identity.AppUser> um) => {|CW1007:um.CheckPasswordAsync|};")]
    [InlineData("UserManagerCheckPasswordLambda",
        "System.Func<Cluckwork.Infrastructure.Modules.Access.Identity.AppUser, string, System.Threading.Tasks.Task<bool>> M(Microsoft.AspNetCore.Identity.UserManager<Cluckwork.Infrastructure.Modules.Access.Identity.AppUser> um) => (u, p) => {|CW1007:um.CheckPasswordAsync(u, p)|};")]
    [InlineData("UserManagerCheckPasswordAlias",
        "using UM = Microsoft.AspNetCore.Identity.UserManager<Cluckwork.Infrastructure.Modules.Access.Identity.AppUser>; using U = Cluckwork.Infrastructure.Modules.Access.Identity.AppUser; public sealed class C { System.Threading.Tasks.Task<bool> M(UM um, U u, string p) => {|CW1007:um.CheckPasswordAsync(u, p)|}; }")]
    [InlineData("UserManagerSubclassInherited",
        "using Microsoft.AspNetCore.Identity; using U = Cluckwork.Infrastructure.Modules.Access.Identity.AppUser; public sealed class SubManager : UserManager<U> { public SubManager() : base(null!, null!, null!, null!, null!, null!, null!, null!, null!) { } } public sealed class C { System.Threading.Tasks.Task<bool> M(SubManager um, U u, string p) => {|CW1007:um.CheckPasswordAsync(u, p)|}; }")]
    [InlineData("UserManagerSubclassOverridden",
        "using Microsoft.AspNetCore.Identity; using U = Cluckwork.Infrastructure.Modules.Access.Identity.AppUser; public sealed class SubManager : UserManager<U> { public SubManager() : base(null!, null!, null!, null!, null!, null!, null!, null!, null!) { } public override System.Threading.Tasks.Task<bool> CheckPasswordAsync(U user, string password) => System.Threading.Tasks.Task.FromResult(false); } public sealed class C { System.Threading.Tasks.Task<bool> M(SubManager um, U u, string p) => {|CW1007:um.CheckPasswordAsync(u, p)|}; }")]
    [InlineData("IPasswordHasherVerifyDirect",
        "Microsoft.AspNetCore.Identity.PasswordVerificationResult M(Microsoft.AspNetCore.Identity.IPasswordHasher<Cluckwork.Infrastructure.Modules.Access.Identity.AppUser> h, Cluckwork.Infrastructure.Modules.Access.Identity.AppUser u, string hash, string p) => {|CW1007:h.VerifyHashedPassword(u, hash, p)|};")]
    [InlineData("IPasswordHasherVerifyViaUserManagerProperty",
        "Microsoft.AspNetCore.Identity.PasswordVerificationResult M(Microsoft.AspNetCore.Identity.UserManager<Cluckwork.Infrastructure.Modules.Access.Identity.AppUser> um, Cluckwork.Infrastructure.Modules.Access.Identity.AppUser u, string hash, string p) => {|CW1007:um.PasswordHasher.VerifyHashedPassword(u, hash, p)|};")]
    [InlineData("IPasswordHasherVerifyGeneric",
        "Microsoft.AspNetCore.Identity.PasswordVerificationResult M<T>(Microsoft.AspNetCore.Identity.IPasswordHasher<T> h, T u, string hash, string p) where T : class => {|CW1007:h.VerifyHashedPassword(u, hash, p)|};")]
    [InlineData("IPasswordHasherVerifyMethodGroup",
        "System.Func<Cluckwork.Infrastructure.Modules.Access.Identity.AppUser, string, string, Microsoft.AspNetCore.Identity.PasswordVerificationResult> M(Microsoft.AspNetCore.Identity.IPasswordHasher<Cluckwork.Infrastructure.Modules.Access.Identity.AppUser> h) => {|CW1007:h.VerifyHashedPassword|};")]
    [InlineData("ConcretePasswordHasherDirect",
        "Microsoft.AspNetCore.Identity.PasswordVerificationResult M(Microsoft.AspNetCore.Identity.PasswordHasher<Cluckwork.Infrastructure.Modules.Access.Identity.AppUser> h, Cluckwork.Infrastructure.Modules.Access.Identity.AppUser u, string hash, string p) => {|CW1007:h.VerifyHashedPassword(u, hash, p)|};")]
    [InlineData("ConcretePasswordHasherMethodGroup",
        "System.Func<Cluckwork.Infrastructure.Modules.Access.Identity.AppUser, string, string, Microsoft.AspNetCore.Identity.PasswordVerificationResult> M(Microsoft.AspNetCore.Identity.PasswordHasher<Cluckwork.Infrastructure.Modules.Access.Identity.AppUser> h) => {|CW1007:h.VerifyHashedPassword|};")]
    [InlineData("CustomHasherImplementation",
        "using Microsoft.AspNetCore.Identity; using U = Cluckwork.Infrastructure.Modules.Access.Identity.AppUser; public sealed class CustomHasher : IPasswordHasher<U> { public string HashPassword(U user, string password) => password; public PasswordVerificationResult VerifyHashedPassword(U user, string hashedPassword, string providedPassword) => PasswordVerificationResult.Failed; } public sealed class C { PasswordVerificationResult M(CustomHasher h, U u, string hash, string p) => {|CW1007:h.VerifyHashedPassword(u, hash, p)|}; }")]
    [InlineData("CustomGenericHasherImplementation",
        "using Microsoft.AspNetCore.Identity; using U = Cluckwork.Infrastructure.Modules.Access.Identity.AppUser; public sealed class CustomHasher<T> : IPasswordHasher<T> where T : class { public string HashPassword(T user, string password) => password; public PasswordVerificationResult VerifyHashedPassword(T user, string hashedPassword, string providedPassword) => PasswordVerificationResult.Failed; } public sealed class C { PasswordVerificationResult M(CustomHasher<U> h, U u, string hash, string p) => {|CW1007:h.VerifyHashedPassword(u, hash, p)|}; }")]
    [InlineData("PasswordHasherSubclassOverridden",
        "using Microsoft.AspNetCore.Identity; using U = Cluckwork.Infrastructure.Modules.Access.Identity.AppUser; public sealed class SubHasher : PasswordHasher<U> { public override PasswordVerificationResult VerifyHashedPassword(U user, string hashedPassword, string providedPassword) => PasswordVerificationResult.Failed; } public sealed class C { PasswordVerificationResult M(SubHasher h, U u, string hash, string p) => {|CW1007:h.VerifyHashedPassword(u, hash, p)|}; }")]
    [InlineData("InheritedInterfaceImplementation",
        "using Microsoft.AspNetCore.Identity; using U = Cluckwork.Infrastructure.Modules.Access.Identity.AppUser; public class BaseHasher { public string HashPassword(U u, string p) => p; public PasswordVerificationResult VerifyHashedPassword(U u, string h, string p) => PasswordVerificationResult.Failed; } public sealed class Custom : BaseHasher, IPasswordHasher<U> { } public sealed class C { PasswordVerificationResult M(Custom hasher, U u, string h, string p) => {|CW1007:hasher.VerifyHashedPassword(u, h, p)|}; }")]
    [InlineData("InheritedInterfaceMethodGroup",
        "using Microsoft.AspNetCore.Identity; using U = Cluckwork.Infrastructure.Modules.Access.Identity.AppUser; public class BaseHasher { public string HashPassword(U u, string p) => p; public PasswordVerificationResult VerifyHashedPassword(U u, string h, string p) => PasswordVerificationResult.Failed; } public sealed class Custom : BaseHasher, IPasswordHasher<U> { } public sealed class C { System.Func<U, string, string, PasswordVerificationResult> M(Custom hasher) => {|CW1007:hasher.VerifyHashedPassword|}; }")]
    [InlineData("ATypeNestedInTheExemptType",
        "namespace Cluckwork.Infrastructure.Modules.Access.Identity { public sealed partial class PasswordVerificationService { private sealed class Inner { Microsoft.AspNetCore.Identity.PasswordVerificationResult M(Microsoft.AspNetCore.Identity.IPasswordHasher<AppUser> h, AppUser u, string hash, string p) => {|CW1007:h.VerifyHashedPassword(u, hash, p)|}; } } }")]
    [InlineData("TheExemptNameInAnotherNamespace",
        "namespace Cluckwork.Infrastructure.Jobs { public sealed class PasswordVerificationService { System.Threading.Tasks.Task<bool> M(Microsoft.AspNetCore.Identity.UserManager<Cluckwork.Infrastructure.Modules.Access.Identity.AppUser> um, Cluckwork.Infrastructure.Modules.Access.Identity.AppUser u, string p) => {|CW1007:um.CheckPasswordAsync(u, p)|}; } }")]
    public Task APasswordVerification_OutsidePasswordVerificationService_IsCW1007(string shape, string member) =>
        Run(shape, member).RunAsync();

    [Fact]
    public Task ALookAlikeServiceInAnotherAssembly_IsNotExempt() => Run("LookAlike",
        "namespace Cluckwork.Infrastructure.Modules.Access.Identity { public sealed class AppUser { } " +
        "public sealed class PasswordVerificationService { " +
        "public Microsoft.AspNetCore.Identity.PasswordVerificationResult M(Microsoft.AspNetCore.Identity.IPasswordHasher<AppUser> h, AppUser u, string hash, string p) => {|CW1007:h.VerifyHashedPassword(u, hash, p)|}; " +
        "public System.Threading.Tasks.Task<bool> N(Microsoft.AspNetCore.Identity.UserManager<AppUser> um, AppUser u, string p) => {|CW1007:um.CheckPasswordAsync(u, p)|}; } }",
        assembly: "Cluckwork.Api", withServiceStub: false).RunAsync();

    [Theory]
    [InlineData("HashPasswordIsAllowed",
        "string M(Microsoft.AspNetCore.Identity.IPasswordHasher<Cluckwork.Infrastructure.Modules.Access.Identity.AppUser> h, Cluckwork.Infrastructure.Modules.Access.Identity.AppUser u, string p) => h.HashPassword(u, p);")]
    [InlineData("OtherUserManagerMethodsAreAllowed",
        "System.Threading.Tasks.Task<Cluckwork.Infrastructure.Modules.Access.Identity.AppUser?> M(Microsoft.AspNetCore.Identity.UserManager<Cluckwork.Infrastructure.Modules.Access.Identity.AppUser> um, string id) => um.FindByIdAsync(id);")]
    [InlineData("UnrelatedTypeWithMatchingMethodNames",
        "public sealed class Fake { public bool CheckPasswordAsync(object u, string p) => false; public int VerifyHashedPassword(object u, string h, string p) => 0; } public sealed class C { object[] M(Fake f) => [f.CheckPasswordAsync(f, \"\"), f.VerifyHashedPassword(f, \"\", \"\")]; }")]
    [InlineData("DerivedNonHasherCallingInheritedVerifyHashedPassword",
        "using Microsoft.AspNetCore.Identity; using U = Cluckwork.Infrastructure.Modules.Access.Identity.AppUser; public class BaseHasher { public string HashPassword(U u, string p) => p; public PasswordVerificationResult VerifyHashedPassword(U u, string h, string p) => PasswordVerificationResult.Failed; } public sealed class DerivedNonHasher : BaseHasher { } public sealed class C { PasswordVerificationResult M(DerivedNonHasher hasher, U u, string h, string p) => hasher.VerifyHashedPassword(u, h, p); System.Func<U, string, string, PasswordVerificationResult> N(DerivedNonHasher hasher) => hasher.VerifyHashedPassword; }")]
    public Task PasswordVerificationService_AndNonVerificationCalls_AreClean(string shape, string member) =>
        Run(shape, member).RunAsync();

    private static CSharpAnalyzerTest<PasswordVerificationAnalyzer, XunitAnalyzerVerifier> Run(
        string shape, string member, string assembly = "Cluckwork.Infrastructure", bool withServiceStub = true)
    {
        var wholeFile = member.StartsWith("namespace", StringComparison.Ordinal)
            || member.StartsWith("using", StringComparison.Ordinal)
            || member.StartsWith("public sealed class", StringComparison.Ordinal);
        var test = new CSharpAnalyzerTest<PasswordVerificationAnalyzer, XunitAnalyzerVerifier>
        {
            ReferenceAssemblies = new ReferenceAssemblies("net10.0"),
            TestCode = $"#nullable enable\n// {shape}\n{(wholeFile ? member : $"public sealed class C {{ {member} }}")}",
        };
        if (withServiceStub)
            test.TestState.Sources.Add(("/PasswordVerificationService.cs", IdentityStub));
        test.SolutionTransforms.Add((solution, _) => solution.Projects.Aggregate(solution, (s, project) =>
            s.AddMetadataReferences(project.Id, RuntimeReferences.Value).WithProjectAssemblyName(project.Id, assembly)));
        return test;
    }

    private sealed class XunitAnalyzerVerifier(System.Collections.Immutable.ImmutableStack<string> context)
        : DefaultVerifier(context)
    {
        public XunitAnalyzerVerifier()
            : this([]) { }

        public override void Equal<T>(T expected, T actual, string? message = null)
        {
            if (!EqualityComparer<T>.Default.Equals(expected, actual))
                Assert.Fail(CreateMessage(message ?? $"Expected {expected}, got {actual}."));
        }

        [System.Diagnostics.CodeAnalysis.DoesNotReturn]
        public override void Fail(string? message = null) =>
            Assert.Fail(CreateMessage(message ?? "Analyzer verification failed."));

        public override IVerifier PushContext(string context) =>
            new XunitAnalyzerVerifier(Context.Push(context));
    }

    private static readonly Lazy<MetadataReference[]> RuntimeReferences = new(() =>
    {
        var tpa = ((string)AppContext.GetData("TRUSTED_PLATFORM_ASSEMBLIES")!).Split(Path.PathSeparator)
            .Where(path => Path.GetFileName(path) is "System.Private.CoreLib.dll" or "System.Runtime.dll" or "System.Threading.Tasks.dll" or "System.ComponentModel.dll")
            .Select(path => (MetadataReference)MetadataReference.CreateFromFile(path));
        return
        [
            .. tpa,
            MetadataReference.CreateFromFile(typeof(UserManager<>).Assembly.Location),
            MetadataReference.CreateFromFile(typeof(Microsoft.Extensions.Options.IOptions<>).Assembly.Location),
            MetadataReference.CreateFromFile(typeof(Microsoft.Extensions.Logging.ILogger<>).Assembly.Location),
        ];
    });
}
