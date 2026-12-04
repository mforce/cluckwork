using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Commerce.Contracts;
using Cluckwork.Application.Modules.EggOperations.Contracts;
using Cluckwork.Application.Modules.Farm.Accounts;
using Cluckwork.Domain.Modules.Commerce.Sales;
using Cluckwork.Domain.Modules.Farm.Accounts;
using Cluckwork.Domain.Modules.Farm.Contracts;
using Cluckwork.Application.Common;
using Microsoft.Extensions.Logging;

namespace Cluckwork.Application.Modules.Commerce.Sales.ConfirmSale;

public sealed class ConfirmSaleHandler(
    IAccountRepository accounts,
    ISalesOrderRepository salesOrders,
    IEggStock eggStock,
    IEggGradeLookup eggGrades,
    ISalesOrderAllocationRepository allocations,
    IAccessLookup access,
    IAuditWriter audit,
    IUnitOfWork unitOfWork,
    IClock clock,
    ILogger<ConfirmSaleHandler> logger)
{
    // Implements functional spec §10.9.1 pessimistic-lock FIFO allocation,
    // extended by #612's Account → SalesOrder → EggLots lock ordering:
    //   BEGIN
    //     SELECT Account FOR SHARE (source of the farm date AND the policy)
    //     SELECT SalesOrder FOR UPDATE (fresh — never a pre-transaction read)
    //     CheckCanConfirm(discount reason) before touching stock
    //     re-read the caller's effective role; a now-forbidden caller -> 403
    //     refuse a ceiling-bound actor's over-ceiling line (#727) before stock
    //     for a plain Worker, read committed UserRoleAssignment rows
    //     SELECT candidate egg_lots FOR UPDATE (ONE statement, farm-wide)
    //     plan the whole order in memory (assigned-first under AssignedFlocksOnly)
    //     apply only a successful plan; update egg_lots.quantity_available + version
    //   COMMIT  (conflict/insufficient → 409/422)
    public async Task<Result<ConfirmSaleResponse>> HandleAsync(
        ConfirmSaleCommand command, Guid accountId, Guid actingUserId, CancellationToken ct)
    {
        var reason = SaleConfirmationPolicy.ParseDiscountReason(command.DiscountReasonCode);
        if (reason.IsFailure)
            return Result.Failure<ConfirmSaleResponse>(reason.Error);

        Result<ConfirmSaleResponse>? failure = null;
        SalesOrder? confirmedOrder = null;
        var allocationDate = default(DateOnly);

        await unitOfWork.ExecuteInTransactionAsync(async transactionCt =>
        {
            // 1 — Account FOR SHARE: also the single source of the farm date
            // and the allocation policy read below, so both see the SAME row
            // a concurrent settings/currency write would otherwise race.
            var account = await accounts.GetCurrentSharedLockedAsync(transactionCt);
            if (account is null)
            {
                failure = Result.Failure<ConfirmSaleResponse>(Error.NotFound(nameof(Account), accountId));
                return false;
            }

            // 2 — the farm date from the JUST-locked row, never a separately
            // (and possibly staler) read Account instance. Same fail-closed
            // shape as FarmClock: an unusable zone must throw, not guess UTC.
            try
            {
                allocationDate = clock.TodayInZone(account.TimeZoneId);
            }
            catch (Exception ex) when (
                ex is TimeZoneNotFoundException or InvalidTimeZoneException or ArgumentException)
            {
                // Same fail-closed contract as FarmClock (Application cannot
                // reference its Infrastructure exception type, so this is a
                // plain invariant failure): an unusable stored zone means
                // something is wired wrong, not "this farm is on UTC".
                throw new InvalidOperationException(
                    $"The farm's timezone ('{account.TimeZoneId}') is not usable, " +
                    "so no date-dependent operation can be trusted.", ex);
            }

            // 3 — SalesOrder FOR UPDATE, fresh. Serializes a confirm racing a
            // confirm/void of the SAME order; the old pre-transaction tracked
            // read is gone.
            var order = await salesOrders.GetByIdLockedAsync(accountId, command.SalesOrderId, transactionCt);
            if (order is null)
            {
                failure = Result.Failure<ConfirmSaleResponse>(
                    Error.NotFound(nameof(SalesOrder), command.SalesOrderId));
                return false;
            }
            if (order.AccountId != accountId)
            {
                failure = Result.Failure<ConfirmSaleResponse>(AppError.TenantMismatch());
                return false;
            }

            // 4 — the precondition BEFORE touching stock: a NotDraft/NoItems
            // order must never even attempt a FIFO lock.
            var canConfirm = order.CheckCanConfirm(reason.Value, command.DiscountReasonNote);
            if (canConfirm.IsFailure)
            {
                failure = Result.Failure<ConfirmSaleResponse>(canConfirm.Error);
                return false;
            }

            // 5 — a FRESH read, not the JWT-issued caller's own claims: the
            // caller's role can have changed while queued behind the Account
            // lock above.
            var role = await access.GetEffectiveRoleAsync(accountId, actingUserId, transactionCt);
            if (role is null || !SaleConfirmationPolicy.AllowedToConfirm(role.Value))
            {
                failure = Result.Failure<ConfirmSaleResponse>(AppError.Forbidden());
                return false;
            }

            // 5b — the ceiling (#727). The ORDER's own rules were checked at
            // step 4; this one is about the ACTOR, so it needs the role read
            // above and belongs here — before any stock is touched, matching
            // CheckCanConfirm's own rule.
            //
            // `account` is the row already locked FOR SHARE at step 1, never a
            // fresh read; `role` is the fresh in-transaction read #612 requires.
            // A ceiling checked against a JWT claim, or against a ceiling read
            // outside the lock, would reopen that race.
            if (account.MaxDiscount is { } ceiling
                && !Roles.MayExceedDiscountCeiling(role.Value)
                && order.FindCeilingBreach(ceiling) is { } breach)
            {
                // The grade name resolves through Egg Operations' grade lookup,
                // the same way the insufficient-stock message below does. The
                // domain decides WHO breaches; this composes the refusal,
                // because SalesOrderItem carries an EggGradeId only.
                var gradeName = (await eggGrades.GetAsync(breach.EggGradeId, transactionCt))?.Name
                    ?? breach.EggGradeId.ToString();
                failure = Result.Failure<ConfirmSaleResponse>(
                    SaleConfirmationPolicy.CeilingRefusal(breach, ceiling, gradeName));
                return false;
            }

            // 6 — for a plain Worker ONLY, read committed assignments right
            // before stock (no lock — "committed" is the contract; assignment
            // add/remove is not newly serialized). Zero rows or any farm-wide
            // row (FlockId null) is Unrestricted, matching FlockScopeGuard.
            IReadOnlySet<Guid>? assignedFlockIds = null;
            if (role == EffectiveAccountRole.Worker)
                assignedFlockIds = await access.GetAssignedFlocksAsync(actingUserId, transactionCt);

            // 7 — ONE farm-wide FIFO lock statement for every grade on the
            // order, ordered (ProductionDate, Id). Never filtered by flock in
            // SQL and never called twice (#612 — IEggStock keeps this shape on
            // purpose).
            var gradeIds = order.Items.Select(i => i.EggGradeId).Distinct().ToList();
            var stock = await eggStock.LockForSaleAsync(
                accountId, gradeIds, allocationDate, transactionCt);
            var demand = order.Items
                .Select(i => new SaleDemandLine(i.Id, i.EggGradeId, i.QuantityBase)).ToList();

            // 8 — select a plan over the already-locked lots.
            var selection = SaleStockPlanSelection.Select(stock, demand, assignedFlockIds, account.WorkerSaleAllocationPolicy);
            if (selection.IsFailure)
            {
                failure = Result.Failure<ConfirmSaleResponse>(selection.Error);
                return false;
            }

            var plan = selection.Value;
            if (!plan.IsComplete)
            {
                var gradeId = plan.ShortEggGradeId!.Value;
                var gradeName = (await eggGrades.GetAsync(gradeId, transactionCt))?.Name ?? gradeId.ToString();
                failure = Result.Failure<ConfirmSaleResponse>(SaleStockPlanSelection.DetailedShortfall(plan, gradeName));
                return false;
            }

            // 9 — apply ONLY the successful plan. The draw's Sale movement
            // references the ALLOCATION, so its id exists first.
            var allocationRows = new List<SalesOrderAllocation>();
            foreach (var draw in plan.Draws)
            {
                var allocation = SalesOrderAllocation.Create(
                    accountId, order.Id, draw.LineId, draw.EggLotId, draw.Quantity);
                allocationRows.Add(allocation);
                await stock.DrawAsync(draw, nameof(SalesOrderAllocation), allocation.Id, transactionCt);
            }

            var confirmResult = order.Confirm(reason.Value, command.DiscountReasonNote);
            if (confirmResult.IsFailure)
                throw new InvalidOperationException(
                    $"SalesOrder.Confirm contradicted its own CheckCanConfirm for order {order.Id}: " +
                    confirmResult.Error.Description);

            await allocations.AddRangeAsync(allocationRows, transactionCt);

            // #721 — the reason rides on the audit row too, not only the
            // SalesOrders columns: History and #745-style Details columns
            // read audit events, never the aggregate directly. This is not a
            // second source of truth — the reason is write-once (set only by
            // this Confirm call, never edited afterward) and the row commits
            // in the SAME transaction as the columns below it, so the two
            // cannot disagree. Omitted entirely when the order gave nothing
            // away: `order.DiscountReasonCode` is null then, and a payload of
            // nulls is noise, not a fact.
            var discountDetails = order.DiscountReasonCode is { } discountReasonCodeForAudit
                ? new
                {
                    discountReasonCode = discountReasonCodeForAudit.ToString(),
                    discountReasonNote = order.DiscountReasonNote,
                }
                : null;

            // #494 — INSIDE the transaction, so the event commits with the
            // FIFO allocations or rolls back with them.
            await audit.WriteAsync(
                AuditActions.SalesOrderConfirm, nameof(SalesOrder), order.Id,
                details: discountDetails, ct: transactionCt);

            confirmedOrder = order;
            return true;
        }, ct);

        if (failure is not null)
            return failure.LogFailure(logger, "ConfirmSale");

        logger.LogInformation(
            "Sales order {SalesOrderId} confirmed on {AllocationDate}: {ItemCount} lines allocated FIFO",
            confirmedOrder!.Id, allocationDate, confirmedOrder.Items.Count);
        return Result.Success(new ConfirmSaleResponse(confirmedOrder.Id, confirmedOrder.Status.ToString()));
    }
}
