using Cluckwork.Infrastructure.Modules.Access.Identity;
using Cluckwork.Application.Modules.Access.Users;

namespace Cluckwork.Application.Tests.Architecture;

public sealed class AccessOwnershipClaimTests
{
    // Access owns these identity ports and implementations through its contracted namespaces.
    [Theory]
    [InlineData(typeof(ISessionAuthenticationService))]
    [InlineData(typeof(SignInContract), "Cluckwork.Infrastructure.Modules.Access.Identity.SessionAuthenticationService")]
    [InlineData(typeof(IUserAdministrationService))]
    [InlineData(typeof(SignInContract), "Cluckwork.Infrastructure.Modules.Access.Identity.UserAdministrationService")]
    [InlineData(typeof(IUserFactorManagementService))]
    [InlineData(typeof(UserFactorManagementService))]
    [InlineData(typeof(IUserProfileService))]
    [InlineData(typeof(UserProfileService))]
    [InlineData(typeof(IStepUpGrantService))]
    [InlineData(typeof(IPasskeyService))]
    [InlineData(typeof(IPasswordChangeService))]
    public void IdentityPortIsOwnedByContractedAccessThroughItsNamespace(Type type, string? implementation = null)
    {
        var ledger = RealModuleLedger.Value;
        var access = Assert.Single(ledger.Owners, owner => owner.Name == "Access");
        Assert.NotEmpty(access.Contract);

        var errors = new List<string>();
        var index = ModuleLedgerScanner.BuildNamespaceIndex(ledger, errors);
        Assert.Empty(errors);
        var name = implementation is null ? type.FullName! : type.Assembly.GetType(implementation, throwOnError: true)!.FullName!;
        var owner = ModuleLedgerScanner.Resolve(index, name, declared: true);
        Assert.NotNull(owner);
        Assert.Equal("Access", owner.Value.Owner);
        Assert.True(index[owner.Value.Namespace].Subtree, $"{name} must be owned through a namespace");
    }
}
