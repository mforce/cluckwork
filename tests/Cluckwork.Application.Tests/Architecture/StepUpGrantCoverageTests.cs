using System.Text.Json;
using Cluckwork.Application.Tests.TenantBypass;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Microsoft.CodeAnalysis.Operations;

namespace Cluckwork.Application.Tests.Architecture;

public sealed class StepUpGrantCoverageTests
{
    private const string Contracts = "Cluckwork.Application.Modules.Access.Contracts.";
    private const string Users = "Cluckwork.Application.Modules.Access.Users.";
    private const string Identity = "Cluckwork.Infrastructure.Modules.Access.Identity.";
    private const string Result = "Cluckwork.Domain.Common.Result";
    private static Compilation Production => CompatibilityExceptionScanner.VerifiedRealTreeInfrastructureAndDependents().Infrastructure;

    [Fact]
    public void EveryTokenBearingAccessMethodDefersWorkUntilValidationSucceeds()
    {
        var (infrastructure, dependents) = CompatibilityExceptionScanner.VerifiedRealTreeInfrastructureAndDependents();
        const string application = "Cluckwork.Application";
        var src = Path.Combine(GuardScanner.FindRepoRoot(AppContext.BaseDirectory)!, "src");
        var projects = dependents.Select(p => WithRestoredPackageReferences(src, p)).Prepend(infrastructure).ToDictionary(c => c.AssemblyName!);
        foreach (var project in CompatibilityExceptionScanner.ProjectsReferencing(src, application).Prepend(application))
            if (!projects.ContainsKey(project))
                projects.Add(project, CompatibilityExceptionScanner.RealTreeProjectCompilation(project));
        foreach (var project in projects.Values)
        {
            // Compile adds a pathless implicit-usings tree, even if no production files were found.
            Assert.Contains(project.SyntaxTrees, tree => !string.IsNullOrEmpty(tree.FilePath));
            var diagnostics = project == infrastructure
                ? CompatibilityExceptionScanner.RealTreeInfrastructureErrors.Value
                : project.GetDiagnostics().Where(d => d.Severity == DiagnosticSeverity.Error);
            var errors = diagnostics
                .Where(d => InDiscoverySyntax(d) || (project.AssemblyName, d.Id) switch
                {
                    (application or "Cluckwork.Api", "CS8795") => false, // Source generators supply partial implementations.
                    ("Cluckwork.Api", "CS8805") => false, // Compile models the top-level API program as a library.
                    _ => true
                }).ToList();
            Assert.True(errors.Count == 0, $"{project.AssemblyName} failed to bind:{Environment.NewLine}{string.Join(Environment.NewLine, errors)}");
        }
        var (methods, missing) = Candidates([.. projects.Values]);
        Assert.True(missing.Count == 0, "Missing Access implementations:" + Environment.NewLine + string.Join(Environment.NewLine, missing));
        Assert.True(methods.Count >= 16, $"Only {methods.Count} gated methods found.");
        var ungated = methods.Where(entry => !Gated(entry)).Select(e => $"{e.Method.ContainingType.Name}.{e.Method.Name}").Order().ToList();
        Assert.True(ungated.Count == 0, "Ungated step-up Access methods:" + Environment.NewLine + string.Join(Environment.NewLine, ungated));

        var extensions = infrastructure.GetTypeByMetadataName(Identity + "StepUpGrantExtensions")!;
        var gates = extensions.GetMembers("WithGrantAsync").OfType<IMethodSymbol>().ToList();
        Assert.Equal(2, gates.Count);
        Assert.All(gates, gate => Assert.True(ValidGrantBody(infrastructure, gate), gate.ToDisplayString()));
    }

    // Dependents use packages the Application test host does not load. CI restores their compile assets before this suite.
    private static Compilation WithRestoredPackageReferences(string src, Compilation project)
    {
        using var stream = File.OpenRead(Path.Combine(src, project.AssemblyName!, "obj", "project.assets.json"));
        using var assets = JsonDocument.Parse(stream);
        var root = assets.RootElement;
        var target = root.GetProperty("targets").EnumerateObject().Single(t => !t.Name.Contains('/')).Value;
        var folders = root.GetProperty("packageFolders").EnumerateObject().Select(f => f.Name).ToArray();
        var libraries = root.GetProperty("libraries");
        var packageNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var references = new List<MetadataReference>();
        foreach (var library in target.EnumerateObject())
        {
            if (library.Value.GetProperty("type").GetString() != "package" || !library.Value.TryGetProperty("compile", out var compile))
                continue;
            var directory = libraries.GetProperty(library.Name).GetProperty("path").GetString()!;
            foreach (var asset in compile.EnumerateObject())
                if (asset.Name.EndsWith(".dll", StringComparison.OrdinalIgnoreCase) && packageNames.Add(Path.GetFileName(asset.Name)))
                    references.Add(MetadataReference.CreateFromFile(folders.Select(f => Path.Combine(f, directory, asset.Name)).First(File.Exists)));
        }
        return project.WithReferences(project.References.Where(r => r is not PortableExecutableReference pe
            || !packageNames.Contains(Path.GetFileName(pe.FilePath)!)).Concat(references));
    }

    private static bool InDiscoverySyntax(Diagnostic diagnostic) =>
        diagnostic.Location.SourceTree?.GetRoot().FindNode(diagnostic.Location.SourceSpan, getInnermostNodeForTie: true)
            .AncestorsAndSelf().Any(node => node is BaseListSyntax or ParameterListSyntax or TypeParameterConstraintClauseSyntax) == true;

    [Fact]
    public void DiscoveryDiagnosticsIncludeBaseListsParametersAndConstraints()
    {
        const string source = "class Probe<T> : MissingBase where T : MissingConstraint { void M(MissingParameter p) { MissingCall(); } }";
        var tree = CSharpSyntaxTree.ParseText(source, ModuleLedgerScanner.ParseOptions);
        var errors = Production.AddSyntaxTrees(tree).GetSemanticModel(tree).GetDiagnostics()
            .Where(d => d.Severity == DiagnosticSeverity.Error).ToList();
        Assert.Equal(4, errors.Count);
        Assert.Equal(["MissingBase", "MissingConstraint", "MissingParameter"],
            errors.Where(InDiscoverySyntax).Select(d => tree.GetText().ToString(d.Location.SourceSpan)).Order());
    }

    private sealed record Entry(Compilation Compilation, IMethodSymbol Method, IParameterSymbol Token, IPropertySymbol? Property, bool Consume);

    private static (IReadOnlyCollection<Entry> Methods, IReadOnlyCollection<string> Missing) Candidates(params Compilation[] projects)
    {
        var required = new HashSet<string>();
        var implemented = new HashSet<string>();
        var entries = new Dictionary<IMethodSymbol, Entry>(SymbolEqualityComparer.Default);
        foreach (var compilation in projects)
        {
            var contracts = compilation.GetTypeByMetadataName(Contracts + "IStepUpGrantContract")!.ContainingNamespace;
            required.UnionWith(contracts.GetTypeMembers().Where(t => t.TypeKind == TypeKind.Interface)
                .SelectMany(i => i.GetMembers().OfType<IMethodSymbol>()).Where(m => TokenParameter(m) is not null)
                .Select(m => m.GetDocumentationCommentId()!));

            foreach (var (signature, implementation) in AccessMethods(compilation, contracts))
            {
                var source = TokenParameter(signature) ?? (implementation is null ? null : TokenParameter(implementation));
                if (source is null) continue;
                Assert.NotNull(implementation);
                implemented.Add(signature.GetDocumentationCommentId()!);
                var project = projects.Single(c => c.AssemblyName == implementation.ContainingAssembly.Name);
                var body = project == compilation ? implementation : (IMethodSymbol)DocumentationCommentId
                    .GetFirstSymbolForDeclarationId(implementation.GetDocumentationCommentId()!, project)!;
                var parameter = body.Parameters[source.Value.Parameter.Ordinal];
                var property = project == compilation ? source.Value.Property : TokenParameter(body)?.Property;
                var consume = Member(signature, Contracts + "IStepUpGrantContract", "ConsumeStepUpGrantAsync");
                if (entries.TryGetValue(body, out var previous))
                {
                    Assert.True(Same(previous.Token, parameter) && Same(previous.Property, property), body.ToDisplayString());
                    consume |= previous.Consume;
                }
                entries[body] = new(project, body, parameter, property, consume);
            }
        }
        return (entries.Values, required.Except(implemented).Order().ToList());
    }

    private static IEnumerable<(IMethodSymbol Signature, IMethodSymbol? Implementation)> AccessMethods(
        Compilation compilation, INamespaceSymbol contracts)
    {
        foreach (var type in compilation.GetSymbolsWithName(_ => true, SymbolFilter.Type).OfType<INamedTypeSymbol>()
            .Where(t => !t.IsAbstract && t.TypeKind is TypeKind.Class or TypeKind.Struct))
        {
            var interfaces = type.AllInterfaces.Where(i => Same(i.ContainingNamespace, contracts)).ToList();
            if (interfaces.Count == 0) continue;
            foreach (var member in interfaces.SelectMany(i => i.GetMembers().OfType<IMethodSymbol>()))
                yield return (member, type.FindImplementationForInterfaceMember(member) as IMethodSymbol);
            foreach (var member in Hierarchy(type).SelectMany(t => t.GetMembers().OfType<IMethodSymbol>())
                .Where(m => m.MethodKind == MethodKind.Ordinary && m.DeclaredAccessibility == Accessibility.Public))
                yield return (member, member);
        }
    }

    private static (IParameterSymbol Parameter, IPropertySymbol? Property)? TokenParameter(IMethodSymbol signature)
    {
        (IParameterSymbol, IPropertySymbol?)? found = null;
        foreach (var parameter in signature.Parameters)
        {
            var property = TokenTypes(parameter.Type).SelectMany(t => t.GetMembers("StepUpToken").OfType<IPropertySymbol>())
                .FirstOrDefault(p => !p.IsStatic && p.GetMethod is not null && p.Type.SpecialType == SpecialType.System_String);
            if (property is null && !(parameter.Type.SpecialType == SpecialType.System_String
                && parameter.Name is "stepUpToken" or "StepUpToken")) continue;
            Assert.Null(found);
            found = (parameter, property);
        }
        return found;
    }

    private static IEnumerable<INamedTypeSymbol> TokenTypes(ITypeSymbol type) => type switch
    {
        ITypeParameterSymbol parameter => parameter.ConstraintTypes.SelectMany(TokenTypes),
        INamedTypeSymbol named => Hierarchy(named).Concat(named.TypeKind == TypeKind.Interface ? named.AllInterfaces : []),
        _ => []
    };

    private static IEnumerable<INamedTypeSymbol> Hierarchy(INamedTypeSymbol type)
    {
        for (var current = type; current is not null; current = current.BaseType) yield return current;
    }

    private static bool Same(ISymbol? a, ISymbol? b) => SymbolEqualityComparer.Default.Equals(a, b);

    private static bool Member(ISymbol symbol, string type, string name)
    {
        if (symbol.Name != name || symbol.ContainingType.ToDisplayString() != type) return false;
        var members = symbol.ContainingType.GetMembers(name).Where(m => m is not IMethodSymbol overload
            || symbol is IMethodSymbol method && overload.Arity == method.Arity);
        return Same(members.Single().OriginalDefinition, symbol.OriginalDefinition);
    }

    private static IBlockOperation Body(Compilation compilation, IMethodSymbol method)
    {
        var node = method.OriginalDefinition.DeclaringSyntaxReferences.Single().GetSyntax();
        var operation = (IMethodBodyOperation)CompatibilityExceptionScanner.SemanticModelFor(compilation, node.SyntaxTree).GetOperation(node)!;
        return (operation.BlockBody ?? operation.ExpressionBody)!;
    }

    private static IOperation? Returned(IBlockOperation body) =>
        body.Operations is [IReturnOperation ret] ? ret.ReturnedValue : null;

    private static IOperation? Unawait(IOperation? value) => value is IAwaitOperation awaited ? awaited.Operation : value;

    private static IOperation? Arg(IInvocationOperation call, string name) =>
        call.Arguments.SingleOrDefault(a => a.Parameter?.Name == name)?.Value;

    private static IAnonymousFunctionOperation? Lambda(IOperation? value) =>
        (value as IDelegateCreationOperation)?.Target as IAnonymousFunctionOperation;

    private static bool Param(IOperation? value, IParameterSymbol parameter) =>
        value is IParameterReferenceOperation reference && Same(reference.Parameter, parameter);

    private static bool Token(IOperation? value, Entry entry) => entry.Property is null
        ? Param(value, entry.Token)
        : value is IPropertyReferenceOperation prop && Same(prop.Property, entry.Property) && Param(prop.Instance, entry.Token);

    private static bool Gated(Entry entry)
    {
        var compilation = entry.Compilation;
        if (Unawait(Returned(Body(compilation, entry.Method))) is not IInvocationOperation call) return false;
        if (Member(call.TargetMethod, Identity + "PasskeyOptions", "WhenPasskeysOnAsync"))
        {
            if (!SafeInputs(call, "work") || !ValidHostWrapper(compilation, call.TargetMethod)
                || Lambda(Arg(call, "work")) is not { } outer
                || Unawait(Returned(outer.Body)) is not IInvocationOperation inner) return false;
            call = inner;
        }

        if (!BindsIdentity(call, entry.Method) || !Token(Arg(call, "stepUpToken"), entry)) return false;
        if (entry.Consume)
            return Member(call.TargetMethod, Users + "IStepUpGrantService", "ValidateAsync")
                && SafeInputs(call, "stepUpToken");
        if (Lambda(Arg(call, "work")) is null) return false;
        if (Member(call.TargetMethod, Identity + "SelfServiceFactorsContract", "WithLastFactorGuardAsync"))
            return SafeInputs(call, "work", "stepUpToken", "leavesNoFactor")
                && Lambda(Arg(call, "leavesNoFactor")) is { } predicate && Pure(Returned(predicate.Body))
                && ValidLastFactorWrapper(compilation, call.TargetMethod);
        return IsGate(call) && SafeInputs(call, "stepUpToken", "work");
    }

    private static bool BindsIdentity(IInvocationOperation call, IMethodSymbol caller) =>
        Arg(call, "accountId") is IParameterReferenceOperation { Parameter.Name: "accountId" } account
        && Arg(call, "userId") is IParameterReferenceOperation user
        && user.Parameter.Name == (caller.Parameters.Any(p => p.Name == "actingUserId") ? "actingUserId" : "userId")
        && Same(account.Parameter.ContainingSymbol, caller) && Same(user.Parameter.ContainingSymbol, caller);

    private static bool IsGate(IInvocationOperation call) =>
        Member(call.TargetMethod, Identity + "StepUpGrantExtensions", "WithGrantAsync");

    private static bool SafeInputs(IInvocationOperation call, params string[] checkedSeparately) =>
        (call.Instance is null || Pure(call.Instance)) && call.Arguments.All(a =>
            a.Parameter is { RefKind: RefKind.None } parameter && (checkedSeparately.Contains(parameter.Name) || Pure(a.Value)));

    // Outside the grant delegate, an unfamiliar expression needs review even if its name sounds read-only.
    private static bool Pure(IOperation? value) => value switch
    {
        IInstanceReferenceOperation or IParameterReferenceOperation or ILiteralOperation => true,
        IFieldReferenceOperation f => f.Field.IsStatic && f.Field.IsReadOnly
            && f.Field.ContainingType.ToDisplayString() == Identity + "SecondFactorErrors"
            && f.Field.Name is "OwnerCannotTurnOff" or "LastFactor" or "PasskeysOff",
        IPropertyReferenceOperation p => Pure(p.Instance) && (Member(p.Property, Contracts + "TwoFactorStatus", "Enabled")
            || Member(p.Property, Contracts + "TwoFactorStatus", "Passkeys")
            || p.Property.Name == "Value" && p.Property.ContainingType.ToDisplayString()
                == "Microsoft.Extensions.Options.IOptions<" + Identity + "PasskeyOptions>"),
        IBinaryOperation { OperatorMethod: null, OperatorKind: BinaryOperatorKind.GreaterThan } b =>
            Pure(b.LeftOperand) && Pure(b.RightOperand),
        IInvocationOperation c => (Member(c.TargetMethod, Identity + "TwoFactorCredentials", "TurnOffLeavesNoFactor")
            || Member(c.TargetMethod, Identity + "TwoFactorCredentials", "PasskeyRemovalLeavesNoFactor"))
            && SafeInputs(c),
        _ => false
    };

    private static bool ValidHostWrapper(Compilation compilation, IMethodSymbol wrapper)
    {
        var method = wrapper.OriginalDefinition;
        return Returned(Body(compilation, method)) is IConditionalOperation
            { Condition: IInvocationOperation host, WhenTrue: IInvocationOperation work, WhenFalse: IInvocationOperation off }
            && Member(host.TargetMethod, Identity + "PasskeyOptions", "IsOnFor") && SafeInputs(host)
            && InvokeParameter(work, method, "work")
            && Member(off.TargetMethod, "System.Threading.Tasks.Task", "FromResult")
            && off.Arguments is [{ Value: IInvocationOperation failure }]
            && Member(failure.TargetMethod, Result, "Failure") && SafeInputs(failure);
    }

    private static bool ValidLastFactorWrapper(Compilation compilation, IMethodSymbol wrapper)
    {
        var method = wrapper.OriginalDefinition;
        return Body(compilation, method).Operations is
            [IConditionalOperation { Condition: IBinaryOperation { OperatorKind: BinaryOperatorKind.ConditionalAnd,
                OperatorMethod: null, LeftOperand: IParameterReferenceOperation keep,
                RightOperand: IInvocationOperation predicate }, WhenTrue: IReturnOperation { ReturnedValue: IInvocationOperation failure },
                WhenFalse: null }, IReturnOperation { ReturnedValue: IAwaitOperation { Operation: IInvocationOperation gate } }]
            && Same(keep.Parameter, Parameter(method, "keepLastFactor")) && InvokeParameter(predicate, method, "leavesNoFactor")
            && predicate.Arguments is [{ Value: IAwaitOperation { Operation: IInvocationOperation status } }]
            && Member(status.TargetMethod, Users + "IUserFactorManagementService", "GetTwoFactorStatusAsync") && SafeInputs(status)
            && Member(failure.TargetMethod, Result, "Failure") && SafeInputs(failure)
            && IsGate(gate) && BindsIdentity(gate, method) && SafeInputs(gate) && Param(Arg(gate, "work"), Parameter(method, "work"))
            && Param(Arg(gate, "stepUpToken"), Parameter(method, "stepUpToken"));
    }

    private static IParameterSymbol Parameter(IMethodSymbol method, string name) => method.Parameters.Single(p => p.Name == name);

    private static bool InvokeParameter(IInvocationOperation call, IMethodSymbol method, string name) =>
        call.TargetMethod.MethodKind == MethodKind.DelegateInvoke && Param(call.Instance, Parameter(method, name));

    private static bool ValidGrantBody(Compilation compilation, IMethodSymbol gate)
    {
        if (Body(compilation, gate).Operations is not
            [IVariableDeclarationGroupOperation { Declarations: [{ Declarators: [var proof] }] },
             IReturnOperation { ReturnedValue: IConditionalOperation { Condition: IPropertyReferenceOperation success,
                 WhenTrue: IAwaitOperation { Operation: IInvocationOperation work }, WhenFalse: var refusal } }]) return false;
        return proof.Initializer?.Value is IAwaitOperation { Operation: IInvocationOperation validate }
            && Member(validate.TargetMethod, Users + "IStepUpGrantService", "ValidateAsync")
            && Param(validate.Instance, Parameter(gate, "stepUp"))
            && validate.Arguments.All(a => Param(a.Value, Parameter(gate, a.Parameter!.Name)))
            && Member(success.Property, Result, "IsSuccess") && IsProof(success.Instance)
            && InvokeParameter(work, gate, "work")
            && (IsProof(refusal) || refusal is IInvocationOperation fail && Member(fail.TargetMethod, Result, "Failure")
                && fail.Arguments is [{ Value: IPropertyReferenceOperation error }]
                && Member(error.Property, Result, "Error") && IsProof(error.Instance));

        bool IsProof(IOperation? value) => value is ILocalReferenceOperation local && Same(local.Local, proof.Symbol);
    }

    [Fact]
    public void FixtureChecksTokenProvenanceAndDeferredExecution()
    {
        const string source = """
            using Cluckwork.Application.Modules.Access.Contracts;
            using Cluckwork.Application.Modules.Access.Users;
            using Cluckwork.Domain.Common;
            using Cluckwork.Infrastructure.Modules.Access.Identity;
            using Gate = Cluckwork.Infrastructure.Modules.Access.Identity.StepUpGrantExtensions;

            interface ITokenCommand { string StepUpToken { get; } }
            record Input(string StepUpToken);
            record Request(string InputToken) : Input(InputToken);

            class Probe(IStepUpGrantService service, CancellationToken ct) : IStepUpGrantContract
            {
                public Task<Result<StepUpGrant>> IssueStepUpGrantAsync(Guid a, Guid u, string? p, string? c,
                    SecondFactorInput.Passkey? key, CancellationToken token) => throw new NotSupportedException();
                Task<Result> IStepUpGrantContract.ConsumeStepUpGrantAsync(Guid accountId, Guid userId, string? renamed, CancellationToken token)
                    => service.ValidateAsync(accountId, userId, renamed, token);
                Task<Result> Write() => Task.FromResult(Result.Success());
                Task<Result> Forward(Func<Task<Result>> work) => work();
                public Task<Result> Aliased(Request command, Guid accountId, Guid userId) => Gate.WithGrantAsync(work: () => Write(), ct: ct,
                    stepUp: service, accountId: accountId, userId: userId, stepUpToken: command.StepUpToken);
                public Task<Result> Constrained<T>(T command, Guid accountId, Guid userId) where T : ITokenCommand =>
                    service.WithGrantAsync(accountId, userId, command.StepUpToken, () => Write(), ct);
                public Task<Result> TargetGrant(string stepUpToken, Guid accountId, Guid actingUserId, Guid userId) =>
                    service.WithGrantAsync(accountId, userId, stepUpToken, () => Write(), ct);
                public Task<Result> WrongActor(string stepUpToken, Guid accountId, Guid userId) =>
                    service.WithGrantAsync(userId, accountId, stepUpToken, () => Write(), ct);
                public Task<Result> Missing(string StepUpToken) => Write();
                public Task<Result> Impostor(string stepUpToken) => WithGrantAsync(stepUpToken, () => Write());
                Task<Result> WithGrantAsync(string? token, Func<Task<Result>> work) => work();
                public Task<Result> Local(string stepUpToken)
                {
                    Task<Result> ForwardLocal() => Write();
                    return ForwardLocal();
                }
                public Task<Result> Different(Request command, Guid accountId, Guid userId) =>
                    service.WithGrantAsync(accountId, userId, new Input("").StepUpToken, () => Write(), ct);
                public Task<Result> Early(string stepUpToken, Guid accountId, Guid userId)
                {
                    var alreadyStarted = Write();
                    return service.WithGrantAsync(accountId, userId, stepUpToken, () => alreadyStarted, ct);
                }
                public Task<Result> Late(string stepUpToken, Guid accountId, Guid userId)
                {
                    _ = service.WithGrantAsync(accountId, userId, stepUpToken, () => Write(), ct);
                    return Write();
                }
                public Task<Result> Dead(string stepUpToken, Guid accountId, Guid userId)
                {
                    Func<Task<Result>> unused = () => service.WithGrantAsync(accountId, userId, stepUpToken, () => Write(), ct);
                    return Write();
                }
                public Task<Result> Indirect(string stepUpToken) => Forward(Write);
                public Task<Result> EagerArgument(string stepUpToken, Guid accountId, Guid userId) =>
                    service.WithGrantAsync(accountId, userId, stepUpToken, () => Write(), Choose(Write()));
                CancellationToken Choose(Task<Result> task) => ct;
            }
            """;
        var tree = CSharpSyntaxTree.ParseText(source, ModuleLedgerScanner.ParseOptions);
        var compilation = Production.AddSyntaxTrees(tree);
        Assert.Empty(compilation.GetSemanticModel(tree).GetDiagnostics().Where(d => d.Severity == DiagnosticSeverity.Error));
        var fixture = Candidates(compilation).Methods.Where(e => e.Method.ContainingType.Name == "Probe").ToList();
        Assert.Equal(14, fixture.Count);
        Assert.NotEmpty(Candidates(Production.RemoveAllSyntaxTrees()).Missing);
        Assert.Equal(["Dead", "Different", "EagerArgument", "Early", "Impostor", "Indirect", "Late", "Local", "Missing", "TargetGrant", "WrongActor"],
            fixture.Where(e => !Gated(e)).Select(e => e.Method.Name).Order(StringComparer.Ordinal));
    }

    [Fact]
    public void FindsSecondImplementationAndConstrainedCommandsInAnotherAssembly()
    {
        const string source = """
            using Cluckwork.Application.Modules.Access.Contracts;
            using Cluckwork.Domain.Common;

            class OtherGrant : IStepUpGrantContract
            {
                public Task<Result<StepUpGrant>> IssueStepUpGrantAsync(Guid a, Guid u, string? password,
                    string? code, SecondFactorInput.Passkey? key, CancellationToken ct) => throw new NotSupportedException();
                public Task<Result> ConsumeStepUpGrantAsync(Guid accountId, Guid userId, string? stepUpToken, CancellationToken ct)
                    => Task.FromResult(Result.Success());
            }

            interface ITokenCommand { string StepUpToken { get; } }
            class OtherCeremonies : IStepUpCeremonies
            {
                public Task<Result<PasskeyCeremonyStart>> StartStepUpPasskeyAsync(Guid a, Guid u, string host, CancellationToken ct)
                    => throw new NotSupportedException();
                public void Direct(string stepUpToken) { }
                public void WriteAsync<T, TBase>(T command) where T : TBase where TBase : ITokenCommand { }
            }
            """;
        const string project = "OtherAccessAdapter";
        var other = CompatibilityExceptionScanner.Compile(project, [CSharpSyntaxTree.ParseText(source, ModuleLedgerScanner.ParseOptions)],
            CompatibilityExceptionScanner.ImplicitUsings, CompatibilityExceptionScanner.References(project));
        Assert.Empty(other.GetDiagnostics().Where(d => d.Severity == DiagnosticSeverity.Error));
        var (methods, missing) = Candidates(Production, other);
        Assert.True(missing.Count == 0, "Missing Access implementations:" + Environment.NewLine + string.Join(Environment.NewLine, missing));
        Assert.Contains(methods, e => e.Compilation == Production && e.Consume && Gated(e));
        Assert.Equal(["OtherCeremonies.Direct", "OtherCeremonies.WriteAsync", "OtherGrant.ConsumeStepUpGrantAsync"],
            methods.Where(e => !Gated(e)).Select(e => $"{e.Method.ContainingType.Name}.{e.Method.Name}").Order());
    }

    [Theory]
    [InlineData("UserAdminContract", "CreateUserAsync", "remove gate")]
    [InlineData("SelfServiceFactorsContract", "RegisterPasskeyAsync", "remove gate")]
    [InlineData("UserAdminContract", "CreateUserAsync", "start work early")]
    [InlineData("UserAdminContract", "CreateUserAsync", "swap identities")]
    [InlineData("UserAdminContract", "CreateUserAsync", "empty token")]
    [InlineData("UserAdminContract", "CreateUserAsync", "local helper")]
    [InlineData("SelfServiceFactorsContract", "WithLastFactorGuardAsync", "invoke work directly", 1)]
    [InlineData("PasskeyOptions", "WhenPasskeysOnAsync", "extra eager call", 1)]
    [InlineData("StepUpGrantContract", "ConsumeStepUpGrantAsync", "discard validation")]
    [InlineData("StepUpGrantExtensions", "WithGrantAsync", "reverse success condition", 0)]
    [InlineData("StepUpGrantExtensions", "WithGrantAsync", "reverse success condition", 1)]
    public void RejectsInMemoryProductionMutation(string owner, string name, string change, int arity = 0)
    {
        var method = Production.GetTypeByMetadataName(Identity + owner)!.GetMembers(name).OfType<IMethodSymbol>()
            .Single(m => m.Arity == arity);
        var original = (MethodDeclarationSyntax)method.DeclaringSyntaxReferences.Single().GetSyntax();
        var tree = original.SyntaxTree;
        var body = Body(Production, method);
        var gate = body.Descendants().OfType<IInvocationOperation>().SingleOrDefault(IsGate);
        var write = gate is null ? null : Lambda(Arg(gate, "work"))?.Body.Operations.OfType<IReturnOperation>()
            .Single().ReturnedValue?.Syntax;
        var mutation = change switch
        {
            "remove gate" => original.ReplaceNode(gate!.Syntax, write!),
            "local helper" => Block($"Task<Result<Guid>> Forward() => {write}; return Forward();"),
            "swap identities" => original.ReplaceNodes(new[] { Arg(gate!, "accountId")!.Syntax, Arg(gate!, "userId")!.Syntax },
                (node, _) => node == Arg(gate!, "accountId")!.Syntax ? Arg(gate!, "userId")!.Syntax : Arg(gate!, "accountId")!.Syntax),
            "empty token" => original.ReplaceNode(Arg(gate!, "stepUpToken")!.Syntax, SyntaxFactory.ParseExpression("string.Empty")),
            "start work early" => Block($"var started = {write}; return {gate!.Syntax.ReplaceNode(write!, SyntaxFactory.IdentifierName("started"))};"),
            "invoke work directly" => Block("return await work();"),
            "extra eager call" => Block($"_ = work(); return {original.ExpressionBody!.Expression};"),
            "discard validation" => Block($"_ = {original.ExpressionBody!.Expression}; return Task.FromResult(Result.Success());"),
            "reverse success condition" => original.ReplaceNode(body.Descendants().OfType<IConditionalOperation>().Single().Condition.Syntax,
                SyntaxFactory.ParseExpression("!proof.IsSuccess")),
            _ => throw new ArgumentOutOfRangeException(nameof(change))
        };
        var edited = tree.WithRootAndOptions(tree.GetRoot().ReplaceNode(original, mutation), tree.Options);
        var compilation = Production.ReplaceSyntaxTree(tree, edited);
        Assert.Empty(compilation.GetSemanticModel(edited).GetDiagnostics().Where(d => d.Severity == DiagnosticSeverity.Error));
        if (name == "WithGrantAsync")
        {
            var overload = compilation.GetTypeByMetadataName(Identity + owner)!.GetMembers(name).OfType<IMethodSymbol>()
                .Single(m => m.Arity == arity);
            Assert.False(ValidGrantBody(compilation, overload));
            return;
        }
        string[] expected = name switch
        {
            "WithLastFactorGuardAsync" => ["RemovePasskeyAsync", "TurnOffTwoFactorAsync"],
            "WhenPasskeysOnAsync" => ["RegisterPasskeyAsync"],
            _ => [name]
        };
        Assert.Equal(expected, Candidates(compilation).Methods.Where(e => !Gated(e))
            .Select(e => e.Method.Name).Order(StringComparer.Ordinal));

        MethodDeclarationSyntax Block(string statements) => original.WithExpressionBody(null).WithSemicolonToken(default)
            .WithBody((BlockSyntax)SyntaxFactory.ParseStatement("{ " + statements + " }"));
    }
}
