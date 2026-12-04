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
    private static Compilation Production => PasskeyOwnershipTests.Compilations.Value.Infrastructure;

    [Fact]
    public void EveryTokenBearingAccessMethodDefersWorkUntilValidationSucceeds()
    {
        var methods = Candidates(Production).ToList();
        Assert.True(methods.Count >= 16, $"Only {methods.Count} gated methods found.");
        Assert.Empty(methods.Where(entry => !Gated(Production, entry)).Select(entry => entry.Method.ToDisplayString()));

        var extensions = Production.GetTypeByMetadataName(Identity + "StepUpGrantExtensions")!;
        var gates = extensions.GetMembers("WithGrantAsync").OfType<IMethodSymbol>().ToList();
        Assert.Equal(2, gates.Count);
        Assert.All(gates, gate => Assert.True(ValidGrantBody(Production, gate), gate.ToDisplayString()));
    }

    private sealed record Entry(IMethodSymbol Method, IParameterSymbol Token, IPropertySymbol? Property, bool Consume);

    private static IEnumerable<Entry> Candidates(Compilation compilation)
    {
        var contracts = compilation.GetTypeByMetadataName(Contracts + "IStepUpGrantContract")!.ContainingNamespace;
        var required = contracts.GetTypeMembers().Where(t => t.TypeKind == TypeKind.Interface)
            .SelectMany(i => i.GetMembers().OfType<IMethodSymbol>())
            .Where(m => TokenParameter(m) is not null).ToHashSet<IMethodSymbol>(SymbolEqualityComparer.Default);
        var entries = new Dictionary<IMethodSymbol, Entry>(SymbolEqualityComparer.Default);
        foreach (var type in compilation.GetSymbolsWithName(_ => true, SymbolFilter.Type).OfType<INamedTypeSymbol>()
            .Where(t => !t.IsAbstract && t.TypeKind is TypeKind.Class or TypeKind.Struct))
        {
            var interfaces = type.AllInterfaces.Where(i => Same(i.ContainingNamespace, contracts)).ToList();
            var surface = interfaces.SelectMany(i => i.GetMembers().OfType<IMethodSymbol>())
                .Select(member => (Signature: member, Body: type.FindImplementationForInterfaceMember(member) as IMethodSymbol));
            if (interfaces.Any(i => i.Name.EndsWith("Contract", StringComparison.Ordinal)))
                surface = surface.Concat(Hierarchy(type).SelectMany(t => t.GetMembers().OfType<IMethodSymbol>())
                    .Where(m => m.MethodKind == MethodKind.Ordinary && m.DeclaredAccessibility == Accessibility.Public)
                    .Select(m => (m, (IMethodSymbol?)m)));

            foreach (var (signature, body) in surface)
            {
                var source = TokenParameter(signature) ?? (body is null || Same(body, signature) ? null : TokenParameter(body));
                if (source is null) continue;
                Assert.NotNull(body);
                required.Remove(signature);
                var parameter = body.Parameters[source.Value.Parameter.Ordinal];
                var consume = Member(signature, Contracts + "IStepUpGrantContract", "ConsumeStepUpGrantAsync");
                if (entries.TryGetValue(body, out var previous))
                {
                    Assert.True(Same(previous.Token, parameter) && Same(previous.Property, source.Value.Property), body.ToDisplayString());
                    consume |= previous.Consume;
                }
                entries[body] = new(body, parameter, source.Value.Property, consume);
            }
        }
        Assert.Empty(required);
        return entries.Values;
    }

    private static (IParameterSymbol Parameter, IPropertySymbol? Property)? TokenParameter(IMethodSymbol signature)
    {
        (IParameterSymbol, IPropertySymbol?)? found = null;
        foreach (var parameter in signature.Parameters)
        {
            var property = parameter.Type is INamedTypeSymbol named
                ? Hierarchy(named).Concat(named.TypeKind == TypeKind.Interface ? named.AllInterfaces : [])
                    .SelectMany(t => t.GetMembers("StepUpToken").OfType<IPropertySymbol>())
                    .FirstOrDefault(p => !p.IsStatic && p.GetMethod is not null && p.Type.SpecialType == SpecialType.System_String)
                : null;
            if (property is null && !(parameter.Type.SpecialType == SpecialType.System_String
                && parameter.Name is "stepUpToken" or "StepUpToken")) continue;
            Assert.Null(found);
            found = (parameter, property);
        }
        return found;
    }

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
        var operation = (IMethodBodyOperation)compilation.GetSemanticModel(node.SyntaxTree).GetOperation(node)!;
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

    private static bool Gated(Compilation compilation, Entry entry)
    {
        if (Unawait(Returned(Body(compilation, entry.Method))) is not IInvocationOperation call) return false;
        if (Member(call.TargetMethod, Identity + "PasskeyOptions", "WhenPasskeysOnAsync"))
        {
            if (!SafeInputs(call, "work") || !ValidHostWrapper(compilation, call.TargetMethod)
                || Lambda(Arg(call, "work")) is not { } outer
                || Unawait(Returned(outer.Body)) is not IInvocationOperation inner) return false;
            call = inner;
        }

        if (!Token(Arg(call, "stepUpToken"), entry)) return false;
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
            && IsGate(gate) && SafeInputs(gate) && Param(Arg(gate, "work"), Parameter(method, "work"))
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

            record Input(string StepUpToken);
            record Request(string InputToken) : Input(InputToken);

            class Probe(IStepUpGrantService service, Guid account, Guid user, CancellationToken ct) : IStepUpGrantContract
            {
                public Task<Result<StepUpGrant>> IssueStepUpGrantAsync(Guid a, Guid u, string? p, string? c,
                    SecondFactorInput.Passkey? key, CancellationToken token) => throw new NotSupportedException();
                Task<Result> IStepUpGrantContract.ConsumeStepUpGrantAsync(Guid a, Guid u, string? renamed, CancellationToken token)
                    => service.ValidateAsync(a, u, renamed, token);
                Task<Result> Write() => Task.FromResult(Result.Success());
                Task<Result> Forward(Func<Task<Result>> work) => work();
                public Task<Result> Aliased(Request command) => Gate.WithGrantAsync(work: () => Write(), ct: ct,
                    stepUp: service, accountId: account, userId: user, stepUpToken: command.StepUpToken);
                public Task<Result> Missing(string StepUpToken) => Write();
                public Task<Result> Impostor(string stepUpToken) => WithGrantAsync(stepUpToken, () => Write());
                Task<Result> WithGrantAsync(string? token, Func<Task<Result>> work) => work();
                public Task<Result> Local(string stepUpToken)
                {
                    Task<Result> ForwardLocal() => Write();
                    return ForwardLocal();
                }
                public Task<Result> Different(Request command) =>
                    service.WithGrantAsync(account, user, new Input("").StepUpToken, () => Write(), ct);
                public Task<Result> Early(string stepUpToken)
                {
                    var alreadyStarted = Write();
                    return service.WithGrantAsync(account, user, stepUpToken, () => alreadyStarted, ct);
                }
                public Task<Result> Late(string stepUpToken)
                {
                    _ = service.WithGrantAsync(account, user, stepUpToken, () => Write(), ct);
                    return Write();
                }
                public Task<Result> Dead(string stepUpToken)
                {
                    Func<Task<Result>> unused = () => service.WithGrantAsync(account, user, stepUpToken, () => Write(), ct);
                    return Write();
                }
                public Task<Result> Indirect(string stepUpToken) => Forward(Write);
                public Task<Result> EagerArgument(string stepUpToken) =>
                    service.WithGrantAsync(account, user, stepUpToken, () => Write(), Choose(Write()));
                CancellationToken Choose(Task<Result> task) => ct;
            }
            """;
        var tree = CSharpSyntaxTree.ParseText(source, ModuleLedgerScanner.ParseOptions);
        var compilation = Production.AddSyntaxTrees(tree);
        Assert.Empty(compilation.GetSemanticModel(tree).GetDiagnostics().Where(d => d.Severity == DiagnosticSeverity.Error));
        var fixture = Candidates(compilation).Where(e => e.Method.ContainingType.Name == "Probe").ToList();
        Assert.Equal(11, fixture.Count);
        Assert.Throws<Xunit.Sdk.EmptyException>(() => Candidates(Production.RemoveAllSyntaxTrees()));
        Assert.Equal(["Dead", "Different", "EagerArgument", "Early", "Impostor", "Indirect", "Late", "Local", "Missing"],
            fixture.Where(e => !Gated(compilation, e)).Select(e => e.Method.Name).Order(StringComparer.Ordinal));
    }

    [Theory]
    [InlineData("UserAdminContract", "CreateUserAsync", "remove gate")]
    [InlineData("SelfServiceFactorsContract", "RegisterPasskeyAsync", "remove gate")]
    [InlineData("UserAdminContract", "CreateUserAsync", "start work early")]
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
        Assert.Equal(expected, Candidates(compilation).Where(e => !Gated(compilation, e))
            .Select(e => e.Method.Name).Order(StringComparer.Ordinal));

        MethodDeclarationSyntax Block(string statements) => original.WithExpressionBody(null).WithSemicolonToken(default)
            .WithBody((BlockSyntax)SyntaxFactory.ParseStatement("{ " + statements + " }"));
    }
}
