namespace Cluckwork.Domain.Common.Architecture;

[ModuleOwner("Finance", "module",
    Namespaces = [
        "Cluckwork.Domain.Modules.Finance",
        "Cluckwork.Application.Modules.Finance",
        "Cluckwork.Infrastructure.Modules.Finance",
    ])]
[ModuleEdge(
    "Finance", "Farm", "R",
    "CreateExpenseHandler injects Farm's IAccountRepository for the lock-aware currency snapshot an expense binds to (#162, FOR SHARE on the account row), and it and CreateExpenseCategoryHandler attach their rows to Farm's SeedDefaults.FarmId, whose active categories FinanceModule lists. Target matrix row Finance -> Farm = R (#1608). ExpenseRepository implements Farm's ICurrencyBoundRowSource, so Farm's currency probe can ask whether expenses hold farm-currency amounts (#1097).",
    "Cluckwork.Application.Modules.Finance.Expenses.CreateExpense.CreateExpenseHandler",
    "Cluckwork.Application.Modules.Finance.Expenses.CreateExpenseCategory.CreateExpenseCategoryHandler",
    "Cluckwork.Application.Modules.Finance.Expenses.FinanceModule",
    "Cluckwork.Infrastructure.Modules.Finance.Repositories.ExpenseRepository")]
[ModuleEdge(
    "Finance", "FlockManagement", "R",
    "CreateExpenseHandler and AdjustExpenseHandler inject Flock Management's IFlockLookup port to validate the optional flock an expense is attributed to. Design 3.4 row Finance -> Flock = R. ExpenseConfiguration declares the expense's optional foreign key to Flock (#1097).",
    "Cluckwork.Application.Modules.Finance.Expenses.AdjustExpense.AdjustExpenseHandler",
    "Cluckwork.Application.Modules.Finance.Expenses.CreateExpense.CreateExpenseHandler",
    "Cluckwork.Infrastructure.Modules.Finance.Configurations.ExpenseConfiguration")]
internal static class FinanceModuleRules { }
