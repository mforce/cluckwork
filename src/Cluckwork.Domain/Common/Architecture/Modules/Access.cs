namespace Cluckwork.Domain.Common.Architecture;

[ModuleOwner("Access", "module",
    Namespaces = [
        "Cluckwork.Application.Modules.Access",
        "Cluckwork.Infrastructure.Modules.Access",
    ])]
[ModuleEdge(
    "Access", "Commerce", "R",
    "SetStepperUnitHandler reads IEggUnitConversionLookup to reject inactive conversions when a user sets a preference. UpdateEggUnitConversionHandler can deactivate the conversion later. SetStepperUnitValidator checks the EggUnit name. ApplicationUser stores Commerce's EggUnit, ApplicationUserConfiguration maps its name and IUserProfileService, UserProfileService and UserProfile carry it to and from /me. Design 3.4 calls for no Access -> Commerce edge.",
    "Cluckwork.Application.Modules.Access.Contracts.UserProfile",
    "Cluckwork.Application.Modules.Access.Users.IUserProfileService",
    "Cluckwork.Application.Modules.Access.Users.SetStepperUnit.SetStepperUnitHandler",
    "Cluckwork.Application.Modules.Access.Users.SetStepperUnit.SetStepperUnitValidator",
    "Cluckwork.Infrastructure.Modules.Access.Identity.UserProfileService",
    "Cluckwork.Infrastructure.Modules.Access.Identity.ApplicationUser",
    "Cluckwork.Infrastructure.Modules.Access.Configurations.ApplicationUserConfiguration")]
[ModuleEdge(
    "Access", "Farm", "W",
    "AccountRenameService and AccountSuspensionService change Farm's Account. InitialOwnerProvisioning uses Roles.Owner for the initial Owner lookup and creation. AdminRecoveryService, FirstRunAdminService and FirstRunStatusService load Farm's Account or inject Farm's IAccountRepository, and FarmSignInLookup uses that repository for the account-scoped login (#532). UserSessionControl injects it for the account lock under which the two-factor reset and an Owner's passkey removal re-check the actor (#1284). TwoFactorCredentials injects it to read the farm's name and code for the authenticator label (#1274), and PasskeyCredentials to read the farm's name for the passkey label (#1284). CredentialEpochVerifier reads Account.IsActive in the same fresh per-request query as the user's credential epoch, so a suspended farm's credentials stop working at once (#364, #579, #857). The user validators read Farm's Roles for the assignable role set, and IUserRoleAssignmentRepository returns Farm's UserRoleAssignment rows, which FlockAssignmentsContract reads to list a user's flock assignments. IAccessLookup returns Farm's EffectiveAccountRole, and AccessLookup resolves it with Roles.ResolveEffective in its private effective-role routine (#612, #857). Design 3.4 row Access -> Farm = R. AccessFixture (#858) creates the simulation fixture's UserRoleAssignment through the scoped context, and AccessSeedLookup checks the fixture's Owner role by Roles.Owner. Access owns the UserRoleAssignments table (TableOwnerOverrides), so its mapping and store read and write Farm's UserRoleAssignment entity: UserRoleAssignmentConfiguration configures it and UserRoleAssignmentRepository lists, adds and removes it. FlockScopeGuard, declared beside the repository, decides whether a Worker is narrowed to assigned flocks through Roles.ResolveEffective and EffectiveAccountRole (#1097).",
    "Cluckwork.Application.Modules.Access.Users.AssignFlock.AssignFlockHandler",
    "Cluckwork.Application.Modules.Access.Users.AssignFlock.UnassignFlockHandler",
    "Cluckwork.Application.Modules.Access.Users.ChangeUserRole.ChangeUserRoleValidator",
    "Cluckwork.Application.Modules.Access.Users.CreateUser.CreateUserValidator",
    "Cluckwork.Application.Modules.Access.Contracts.IAccessLookup",
    "Cluckwork.Application.Modules.Access.Users.IUserRoleAssignmentRepository",
    "Cluckwork.Infrastructure.Modules.Access.Identity.AccessFixture",
    "Cluckwork.Infrastructure.Modules.Access.Identity.FarmSignInLookup",
    "Cluckwork.Infrastructure.Modules.Access.Identity.AccountUserEditor",
    "Cluckwork.Infrastructure.Modules.Access.Identity.FactorSignIn",
    "Cluckwork.Infrastructure.Modules.Access.Identity.OwnerRoleChange",
    "Cluckwork.Infrastructure.Modules.Access.Identity.RefreshTokenRotation",
    "Cluckwork.Infrastructure.Modules.Access.Identity.OwnerEmailChange",
    "Cluckwork.Infrastructure.Modules.Access.Identity.AccountUserActivation",
    "Cluckwork.Infrastructure.Modules.Access.Identity.AccessLookup",
    "Cluckwork.Infrastructure.Modules.Access.Identity.FlockAssignmentsContract",
    "Cluckwork.Infrastructure.Modules.Access.Identity.AccessSeedLookup",
    "Cluckwork.Infrastructure.Modules.Access.Identity.InitialOwnerProvisioning",
    "Cluckwork.Infrastructure.Modules.Access.Identity.AccountRenameService",
    "Cluckwork.Infrastructure.Modules.Access.Identity.AccountSuspensionService",
    "Cluckwork.Infrastructure.Modules.Access.Identity.AdminRecoveryService",
    "Cluckwork.Infrastructure.Modules.Access.Identity.CredentialEpochVerifier",
    "Cluckwork.Infrastructure.Modules.Access.Identity.FirstRunAdminService",
    "Cluckwork.Infrastructure.Modules.Access.Identity.FirstRunStatusService",
    "Cluckwork.Infrastructure.Modules.Access.Identity.PasskeyCredentials",
    "Cluckwork.Infrastructure.Modules.Access.Identity.TwoFactorCredentials",
    "Cluckwork.Infrastructure.Modules.Access.Identity.UserSessionControl",
    "Cluckwork.Infrastructure.Modules.Access.Configurations.UserRoleAssignmentConfiguration",
    "Cluckwork.Infrastructure.Modules.Access.Repositories.FlockScopeGuard",
    "Cluckwork.Infrastructure.Modules.Access.Repositories.UserRoleAssignmentRepository")]
[ModuleEdge(
    "Access", "FlockManagement", "R",
    "AssignFlockHandler injects Flock Management's IFlockLookup port to prove the flock exists before narrowing a worker to it and to name it in the audit row (#103, spec 5.2/5.3). Design 3.4 row Access -> Flock = R. AccessFixture (#858) reads the same port for the simulation fixture's assignment and audit row. FlockAssignmentsContract names a user's flock assignments through IFlockLookup.GetDisplayNamesAsync, one bounded read whose filters decide which names the caller sees (#613, #859).",
    "Cluckwork.Application.Modules.Access.Users.AssignFlock.AssignFlockHandler",
    "Cluckwork.Infrastructure.Modules.Access.Identity.AccessFixture",
    "Cluckwork.Infrastructure.Modules.Access.Identity.FlockAssignmentsContract")]
internal static class AccessModuleRules { }
