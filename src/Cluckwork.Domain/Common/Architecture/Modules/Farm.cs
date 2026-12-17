namespace Cluckwork.Domain.Common.Architecture;

[ModuleOwner("Farm", "module",
    Namespaces = [
        "Cluckwork.Domain.Modules.Farm",
        "Cluckwork.Application.Modules.Farm",
        "Cluckwork.Infrastructure.Modules.Farm",
    ],
    Seam = [
        "Cluckwork.Application.Modules.Farm.Accounts.IAccountRepository",
        "Cluckwork.Application.Modules.Farm.Accounts.ICurrencyBoundRowSource",
        "Cluckwork.Domain.Modules.Farm.Accounts.Account",
        "Cluckwork.Domain.Modules.Farm.Accounts.UserRoleAssignment",
    ])]
internal static class FarmModuleRules { }
