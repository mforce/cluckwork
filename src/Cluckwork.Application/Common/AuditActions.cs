namespace Cluckwork.Application.Common;

// #258 — stable audit action identifiers, hoisted out of inline string
// literals at every audit.WriteAsync(...) call site so the vocabulary is
// machine-enumerable (AuditVocabularyCoverageTests reflects over this class)
// rather than re-derived by grepping call sites, which cannot see a value
// that reaches WriteAsync through a variable (AdminPasswordReset's
// ResetPasswordAndRevokeAsync takes its action as a parameter — the literal
// lives at ITS two callers, not at the WriteAsync call itself).
//
// This is the SPA's contract, not just an internal convention: AuditPage's
// action filter is driven by web/src/i18n/enums.ts's AUDIT_ACTION_VALUES,
// which must be a 1:1 match with every value emitted here (#247 was the
// symptom of it drifting; this + the coverage test is the prevention #247
// asked for). Treat this list like a public API: add, never rename or
// repurpose an existing value — a rename desyncs any saved filter/dashboard
// built against the old string.
public static class AuditActions
{
    public const string AccountProvisioned = "Account.Provisioned";
    public const string DailyEntryAdjust = "DailyEntry.Adjust";
    public const string DailyEntryVoid = "DailyEntry.Void";
    public const string SalesOrderVoid = "SalesOrder.Void";
    public const string PaymentVoid = "Payment.Void";
    public const string ExpenseAdjust = "Expense.Adjust";
    public const string ExpenseCategoryUpdate = "ExpenseCategory.Update";
    public const string InventoryItemAdjust = "InventoryItem.Adjust";
    public const string WaterUsageCorrect = "WaterUsage.Correct";
    public const string FlockBirdMovement = "Flock.BirdMovement";
    public const string FlockUpdate = "Flock.Update";
    public const string FlockDeplete = "Flock.Deplete";
    public const string FlockArchive = "Flock.Archive";
    public const string FlockReactivate = "Flock.Reactivate";
    public const string EggGradeUpdate = "EggGrade.Update";
    public const string EggGradeActivate = "EggGrade.Activate";
    public const string EggGradeDeactivate = "EggGrade.Deactivate";
    public const string UserCreate = "User.Create";
    public const string UserUpdate = "User.Update";
    public const string UserPasswordSet = "User.PasswordSet";
    public const string UserPasswordChanged = "User.PasswordChanged";
    public const string UserRoleChanged = "User.RoleChanged";
    public const string UserEmailChanged = "User.EmailChanged";
    public const string UserDisabled = "User.Disabled";
    public const string UserEnabled = "User.Enabled";
    public const string UserBreakGlassReset = "User.BreakGlassReset";
    // #1274 decision 19 — a recovery code signed the user in (#1278), or, from
    // #1279, stepped them up. Details carry the codes left, never a code.
    public const string UserRecoveryCodeUsed = "User.RecoveryCodeUsed";
    // #1280 — the user turned their own two-factor off. No details.
    public const string UserTwoFactorDisabled = "User.TwoFactorDisabled";
    // #1280 — an Owner reset another user's two-factor. Details carry
    // pending: true when only a started enrolment ended.
    public const string UserTwoFactorReset = "User.TwoFactorReset";
    // #1277 — the user confirmed an enrolment. Details carry replaced: true
    // when an enrolled user swapped the authenticator.
    public const string UserTwoFactorEnabled = "User.TwoFactorEnabled";
    // #1277 — the user replaced their recovery codes. No details, never a code.
    public const string UserRecoveryCodesRegenerated = "User.RecoveryCodesRegenerated";
    // #1284 (record 1282 decision 19) — passkeys. Registered carries
    // firstFactor: true when it ended every other session; RemovedByOwner and
    // Cleared carry the count, Cleared also the operator's reason. Never a
    // credential id or key.
    public const string UserPasskeyRegistered = "User.PasskeyRegistered";
    public const string UserPasskeyRenamed = "User.PasskeyRenamed";
    public const string UserPasskeyRemoved = "User.PasskeyRemoved";
    public const string UserPasskeysRemovedByOwner = "User.PasskeysRemovedByOwner";
    public const string UserPasskeysCleared = "User.PasskeysCleared";
    public const string UserFlockAssign = "User.FlockAssign";
    public const string UserFlockUnassign = "User.FlockUnassign";
    // #799 — a person's connected app was disconnected, by them or by the farm's Owner;
    // the actor says which. Written only when something was revoked.
    public const string UserAppDisconnected = "User.AppDisconnected";
    // #799 — a person approved a connected app on the consent screen (#798): a first
    // approval or one for wider scopes, each a new authorization. Reconnected is an
    // approval that reused one already covering every scope asked for. Both spend the
    // person's password; details carry the app and the granted scopes.
    public const string UserAppConnected = "User.AppConnected";
    public const string UserAppReconnected = "User.AppReconnected";
    public const string AccountExport = "Account.Export";
    public const string AccountSetLogo = "Account.SetLogo";
    public const string AccountRemoveLogo = "Account.RemoveLogo";
    public const string AccountSetBanner = "Account.SetBanner";
    public const string AccountRemoveBanner = "Account.RemoveBanner";
    public const string AccountUpdateSettings = "Account.UpdateSettings";
    // #534 — the operator lifecycle verbs. Written ONLY on a real state change:
    // re-running `suspend-account` against an already-suspended farm still
    // re-revokes its sessions but appends no second row, so the trail reads as
    // one row per actual transition rather than one per operator keystroke.
    public const string AccountSuspend = "Account.Suspend";
    public const string AccountReactivate = "Account.Reactivate";
    // #732 — the farm code changed. Written ONLY on a real change: renaming a farm to the
    // code it already has is a no-op and appends nothing, so the trail stays one row per
    // actual change. The row carries from/to, because the code it names is gone.
    public const string AccountRename = "Account.Rename";
    public const string ProductCreate = "Product.Create";
    public const string ProductUpdate = "Product.Update";
    public const string ProductActivate = "Product.Activate";
    public const string ProductDeactivate = "Product.Deactivate";
    public const string EggUnitConversionUpdate = "EggUnitConversion.Update";
    public const string EggLotMovement = "EggLot.Movement";
    public const string FlockCreate = "Flock.Create";
    public const string DailyEntryCreate = "DailyEntry.Create";
    // Submitting mints the egg lots, so it alters stock and belongs in the
    // trail on its own merits. It is also the ONLY record of who made a day's
    // numbers official, which #494 shows as the entry's last change whenever
    // that is someone other than the person who drafted it.
    public const string DailyEntrySubmit = "DailyEntry.Submit";
    // Editing a DRAFT. Recorded even though it moves no stock, because it is
    // the only thing that binds a person to the numbers: without it, a farmhand
    // who rewrites somebody else's draft before it is submitted leaves no trace
    // at all, and the submitter is credited with their work. #494's record
    // history hides these when the editor is the record's own creator, so the
    // common case of drafting your own entry stays quiet.
    public const string DailyEntryUpdate = "DailyEntry.Update";
    public const string SalesOrderAddItem = "SalesOrder.AddItem";
    public const string SalesOrderUpdateItem = "SalesOrder.UpdateItem";
    public const string SalesOrderRemoveItem = "SalesOrder.RemoveItem";
    public const string SalesOrderCreate = "SalesOrder.Create";
    // Confirming allocates stock FIFO — the order's equivalent of submitting a
    // daily entry, and treated identically by #494's record history.
    public const string SalesOrderConfirm = "SalesOrder.Confirm";
    // Cancel is Draft-only so it releases nothing, but it is terminal: a record
    // somebody killed must say who.
    public const string SalesOrderCancel = "SalesOrder.Cancel";
    public const string ExpenseCreate = "Expense.Create";
    // #1313 — feed use, water use and purchases take effect at once, and a connected app
    // can now record them, so each names who recorded it and through which app.
    public const string FeedUsageCreate = "FeedUsage.Create";
    public const string WaterUsageCreate = "WaterUsage.Create";
    public const string InventoryItemPurchase = "InventoryItem.Purchase";
    public const string EggGradeCreate = "EggGrade.Create";
    public const string CustomerCreate = "Customer.Create";
    public const string CustomerUpdate = "Customer.Update";
}
