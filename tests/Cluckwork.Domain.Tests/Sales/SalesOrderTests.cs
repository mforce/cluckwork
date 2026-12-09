using Cluckwork.Domain.Common;
using Cluckwork.Domain.Modules.Commerce.Contracts;
using Cluckwork.Domain.Modules.Commerce.Sales;

namespace Cluckwork.Domain.Tests.Sales;

public sealed class SalesOrderTests
{
    private static SalesOrder MakeDraft() => SalesOrder.Create(
        Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(),
        "SO-TEST", DateOnly.FromDateTime(DateTime.Today), "USD");

    [Fact]
    public void Cancel_Draft_Succeeds_AndBumpsVersion()
    {
        var order = MakeDraft();
        var before = order.Version;

        var result = order.Cancel();

        Assert.True(result.IsSuccess);
        Assert.Equal(SalesOrderStatus.Cancelled, order.Status);
        Assert.Equal(before + 1, order.Version);
    }

    [Fact]
    public void Cancel_Confirmed_Fails()
    {
        var order = MakeDraft();
        order.AddItem(Guid.NewGuid(), ProductType.Egg, Guid.NewGuid(), ProductUnit.Egg, 1, 10, Money.Zero("USD"), null, ListPriceBasis.ProductUnpriced);
        order.Confirm(null, null);

        var result = order.Cancel();
        Assert.True(result.IsFailure);
        Assert.Equal("SalesOrder.NotDraft", result.Error.Code);
    }

    [Fact]
    public void RemoveItem_RecalculatesTotal_AndBumpsVersion()
    {
        // Lines carry no id until EF saves them, so RemoveItem and UpdateItem
        // act on the first line. The second line must be the one that stays.
        var order = MakeDraft();
        var drop = order.AddItem(Guid.NewGuid(), ProductType.Egg, Guid.NewGuid(), ProductUnit.Egg, 1, 10, new Money(100, "USD", 2), null, ListPriceBasis.ProductUnpriced).Value;
        var keep = order.AddItem(Guid.NewGuid(), ProductType.Egg, Guid.NewGuid(), ProductUnit.Egg, 1, 5, new Money(300, "USD", 2), null, ListPriceBasis.ProductUnpriced).Value;
        var before = order.Version;

        var result = order.RemoveItem(drop.Id);

        Assert.True(result.IsSuccess);
        Assert.Same(keep, Assert.Single(order.Items));
        Assert.Equal(1500, order.TotalAmount.MinorUnits);
        Assert.Equal(before + 1, order.Version);
    }

    [Fact]
    public void UpdateItem_RecalculatesTotal()
    {
        var order = MakeDraft();
        var item = order.AddItem(Guid.NewGuid(), ProductType.Egg, Guid.NewGuid(), ProductUnit.Egg, 1, 10, new Money(100, "USD", 2), null, ListPriceBasis.ProductUnpriced).Value;

        var result = order.UpdateItem(item.Id, 4, new Money(250, "USD", 2));

        Assert.True(result.IsSuccess);
        Assert.Equal(1000, order.TotalAmount.MinorUnits);
        Assert.Equal(4, order.Items[0].Quantity);
    }

    private static Result<SalesOrderItem> AddLine(SalesOrder order, long unitPrice, int quantity = 1) =>
        order.AddItem(
            Guid.NewGuid(), ProductType.Egg, Guid.NewGuid(), ProductUnit.Egg, 1, quantity,
            new Money(unitPrice, "USD", 2), null, ListPriceBasis.ProductUnpriced);

    // #1529 — each price below passes the per-line bound the validators hold;
    // only the order total does not fit the stored long. A refusal leaves the
    // lines, the total and Version as they were.
    [Fact]
    public void AddItem_TotalPastTheStorableRange_IsRefused()
    {
        var order = MakeDraft();
        AddLine(order, long.MaxValue - 1);
        Assert.True(AddLine(order, 1).IsSuccess);
        Assert.Equal(long.MaxValue, order.TotalAmount.MinorUnits);
        var before = order.Version;

        var result = AddLine(order, 1);

        Assert.Equal("SalesOrder.TotalTooLarge", result.Error.Code);
        Assert.Equal(2, order.Items.Count);
        Assert.Equal(long.MaxValue, order.TotalAmount.MinorUnits);
        Assert.Equal(before, order.Version);
    }

    // A caller that never meets a validator (#394) can send a line whose own
    // total does not fit.
    [Fact]
    public void AddItem_LineTotalPastTheStorableRange_IsRefused()
    {
        var order = MakeDraft();

        var result = AddLine(order, long.MaxValue, quantity: 2);

        Assert.Equal("SalesOrder.TotalTooLarge", result.Error.Code);
        Assert.Empty(order.Items);
        Assert.Equal(0, order.TotalAmount.MinorUnits);
    }

    // The edit changes quantity and price, and its own line total fits. A
    // refusal must leave both as they were, with the egg count that follows
    // from the quantity.
    [Fact]
    public void UpdateItem_TotalPastTheStorableRange_IsRefused()
    {
        var order = MakeDraft();
        var first = order.AddItem(
            Guid.NewGuid(), ProductType.Egg, Guid.NewGuid(), ProductUnit.Dozen, 12, 1,
            new Money(1, "USD", 2), null, ListPriceBasis.ProductUnpriced).Value;
        AddLine(order, long.MaxValue - 1);
        var before = order.Version;

        var result = order.UpdateItem(first.Id, 2, new Money(3, "USD", 2));

        Assert.Equal("SalesOrder.TotalTooLarge", result.Error.Code);
        Assert.Equal(1, first.Quantity);
        Assert.Equal(12, first.QuantityBase);
        Assert.Equal(1, first.UnitPrice.MinorUnits);
        Assert.Equal(long.MaxValue, order.TotalAmount.MinorUnits);
        Assert.Equal(before, order.Version);
    }

    [Fact]
    public void AddItem_TotalBelowTheStorableRange_IsRefused()
    {
        var order = MakeDraft();
        AddLine(order, long.MinValue);

        var result = AddLine(order, -1);

        Assert.Equal("SalesOrder.TotalTooLarge", result.Error.Code);
        Assert.Single(order.Items);
    }

    // Each line total must fit on its own, even when another line would bring
    // the order total back into range.
    [Fact]
    public void AddItem_LineTotalPastTheStorableRange_IsRefused_EvenWhenTheOrderTotalFits()
    {
        var order = MakeDraft();
        AddLine(order, long.MinValue);

        var result = AddLine(order, long.MaxValue, quantity: 2);

        Assert.Equal("SalesOrder.TotalTooLarge", result.Error.Code);
        Assert.Single(order.Items);
    }

    [Fact]
    public void AddItem_PriceInAnotherCurrency_Throws_AndAddsNoLine()
    {
        var order = MakeDraft();

        Assert.Throws<InvalidOperationException>(() => order.AddItem(
            Guid.NewGuid(), ProductType.Egg, Guid.NewGuid(), ProductUnit.Egg, 1, 1,
            new Money(100, "EUR", 2), null, ListPriceBasis.ProductUnpriced));

        Assert.Empty(order.Items);
    }

    // The lines are summed exactly: a running sum that passes the range and
    // comes back must not refuse a total that fits.
    [Fact]
    public void UpdateItem_TotalThatFits_IsAccepted_WhateverTheLineOrder()
    {
        var order = MakeDraft();
        var first = AddLine(order, 0).Value;
        AddLine(order, long.MaxValue);
        AddLine(order, -1);

        var result = order.UpdateItem(first.Id, 1, new Money(1, "USD", 2));

        Assert.True(result.IsSuccess);
        Assert.Equal(long.MaxValue, order.TotalAmount.MinorUnits);
    }

    // Reachable with a negative line, which the validators refuse, or on a
    // draft stored before #1529.
    [Fact]
    public void RemoveItem_TotalPastTheStorableRange_IsRefused()
    {
        var order = MakeDraft();
        var negative = AddLine(order, -5).Value;
        AddLine(order, long.MaxValue);
        AddLine(order, 5);
        var before = order.Version;

        var result = order.RemoveItem(negative.Id);

        Assert.Equal("SalesOrder.TotalTooLarge", result.Error.Code);
        Assert.Equal(3, order.Items.Count);
        Assert.Equal(long.MaxValue, order.TotalAmount.MinorUnits);
        Assert.Equal(before, order.Version);
    }

    [Fact]
    public void AddItem_StoresTheListPriceItWasGiven()
    {
        var order = SalesOrder.Create(
            Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), "SO-1",
            new DateOnly(2026, 1, 1), "USD");

        var item = order.AddItem(
            Guid.NewGuid(), ProductType.Egg, Guid.NewGuid(), ProductUnit.Egg, 1, 10,
            new Money(400, "USD", 2), listUnitPriceMinorUnits: 450, listPriceBasis: ListPriceBasis.Recorded).Value;

        Assert.Equal(450, item.ListUnitPriceMinorUnits);
    }

    [Theory]
    [InlineData(450L, ListPriceBasis.Recorded)]
    [InlineData(null, ListPriceBasis.ProductUnpriced)]
    [InlineData(null, ListPriceBasis.NotComparable)]
    public void AddItem_AcceptsEveryHonestPairing(long? listPrice, ListPriceBasis basis)
    {
        var order = SalesOrder.Create(
            Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), "SO-1",
            new DateOnly(2026, 1, 1), "USD");

        var item = order.AddItem(
            Guid.NewGuid(), ProductType.Egg, Guid.NewGuid(), ProductUnit.Egg, 1, 10,
            new Money(400, "USD", 2), listPrice, basis).Value;

        Assert.Equal(listPrice, item.ListUnitPriceMinorUnits);
        Assert.Equal(basis, item.ListPriceBasis);
    }

    [Theory]
    [InlineData(null, ListPriceBasis.Recorded)]      // the zero-value trap
    [InlineData(450L, ListPriceBasis.ProductUnpriced)]
    [InlineData(450L, ListPriceBasis.NotComparable)]
    [InlineData(450L, ListPriceBasis.PreDating)]
    [InlineData(null, ListPriceBasis.PreDating)]
    public void AddItem_RefusesAnImpossiblePairing(long? listPrice, ListPriceBasis basis)
    {
        var order = SalesOrder.Create(
            Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), "SO-1",
            new DateOnly(2026, 1, 1), "USD");

        Assert.Throws<ArgumentException>(() => order.AddItem(
            Guid.NewGuid(), ProductType.Egg, Guid.NewGuid(), ProductUnit.Egg, 1, 10,
            new Money(400, "USD", 2), listPrice, basis));
    }

    // #720 R10 — a cast can mint a ListPriceBasis no member names. (ListPriceBasis)99
    // passes the pairing check with either price shape (false != false, since it is
    // not Recorded) and is not PreDating, so without a defined-member check it would
    // persist. Enum.IsDefined is checked BEFORE the pairing check for exactly this.
    [Theory]
    [InlineData(null)]
    [InlineData(450L)]
    public void AddItem_RefusesAnUndefinedBasis(long? listPrice)
    {
        var order = SalesOrder.Create(
            Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), "SO-1",
            new DateOnly(2026, 1, 1), "USD");

        Assert.Throws<ArgumentOutOfRangeException>(() => order.AddItem(
            Guid.NewGuid(), ProductType.Egg, Guid.NewGuid(), ProductUnit.Egg, 1, 10,
            new Money(400, "USD", 2), listPrice, (ListPriceBasis)99));
    }

    [Fact]
    public void UpdateItem_LeavesListUnitPriceUntouched()
    {
        var order = SalesOrder.Create(
            Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), "SO-1",
            new DateOnly(2026, 1, 1), "USD");
        var item = order.AddItem(
            Guid.NewGuid(), ProductType.Egg, Guid.NewGuid(), ProductUnit.Egg, 1, 10,
            new Money(400, "USD", 2), listUnitPriceMinorUnits: 450, listPriceBasis: ListPriceBasis.Recorded).Value;

        order.UpdateItem(item.Id, 20, new Money(300, "USD", 2));

        // The line records what it was SOLD AGAINST. Editing quantity or price
        // does not change what the list price WAS when the line was written.
        Assert.Equal(450, item.ListUnitPriceMinorUnits);
        Assert.Equal(300, item.UnitPrice.MinorUnits);
    }

    [Fact]
    public void RemoveItem_UnknownItem_NotFound()
    {
        var order = MakeDraft();
        var result = order.RemoveItem(Guid.NewGuid());
        Assert.True(result.IsFailure);
        Assert.Equal("SalesOrderItem.NotFound", result.Error.Code);
    }

    [Fact]
    public void RemoveItem_OnConfirmed_Fails()
    {
        var order = MakeDraft();
        var item = order.AddItem(Guid.NewGuid(), ProductType.Egg, Guid.NewGuid(), ProductUnit.Egg, 1, 10, Money.Zero("USD"), null, ListPriceBasis.ProductUnpriced).Value;
        order.Confirm(null, null);

        var result = order.RemoveItem(item.Id);
        Assert.True(result.IsFailure);
        Assert.Equal("SalesOrder.NotDraft", result.Error.Code);
    }

    [Fact]
    public void AddItem_OnCancelled_Fails()
    {
        var order = MakeDraft();
        order.Cancel();

        var result = order.AddItem(Guid.NewGuid(), ProductType.Egg, Guid.NewGuid(), ProductUnit.Egg, 1, 10, Money.Zero("USD"), null, ListPriceBasis.ProductUnpriced);
        Assert.True(result.IsFailure);
        Assert.Equal("SalesOrder.NotDraft", result.Error.Code);
    }

    // #612 — Confirm delegates to CheckCanConfirm, so ConfirmSaleHandler can
    // run the same precondition before touching stock without mutating.
    [Fact]
    public void CheckCanConfirm_Draft_WithItems_Succeeds_AndDoesNotMutate()
    {
        var order = MakeDraft();
        order.AddItem(Guid.NewGuid(), ProductType.Egg, Guid.NewGuid(), ProductUnit.Egg, 1, 10, Money.Zero("USD"), null, ListPriceBasis.ProductUnpriced);
        var before = order.Version;

        var result = order.CheckCanConfirm(null, null);

        Assert.True(result.IsSuccess);
        Assert.Equal(SalesOrderStatus.Draft, order.Status);
        Assert.Equal(before, order.Version);
    }

    [Fact]
    public void CheckCanConfirm_NoItems_Fails_SameCodeAsConfirm()
    {
        var order = MakeDraft();
        var result = order.CheckCanConfirm(null, null);
        Assert.True(result.IsFailure);
        Assert.Equal("SalesOrder.NoItems", result.Error.Code);
    }

    [Fact]
    public void CheckCanConfirm_NotDraft_Fails_SameCodeAsConfirm()
    {
        var order = MakeConfirmed();
        var result = order.CheckCanConfirm(null, null);
        Assert.True(result.IsFailure);
        Assert.Equal("SalesOrder.NotDraft", result.Error.Code);
    }

    private static SalesOrder MakeConfirmed()
    {
        var order = MakeDraft();
        order.AddItem(Guid.NewGuid(), ProductType.Egg, Guid.NewGuid(), ProductUnit.Egg, 1, 10, Money.Zero("USD"), null, ListPriceBasis.ProductUnpriced);
        order.Confirm(null, null);
        return order;
    }

    [Fact]
    public void Void_Confirmed_Succeeds_StoresReason_AndBumpsVersion()
    {
        var order = MakeConfirmed();
        var before = order.Version;

        var result = order.Void("  Confirmed the wrong order  ");

        Assert.True(result.IsSuccess);
        Assert.Equal(SalesOrderStatus.Voided, order.Status);
        Assert.Equal("Confirmed the wrong order", order.VoidReason);
        Assert.Equal(before + 1, order.Version);
        // Lines and total survive for the audit trail.
        Assert.Single(order.Items);
    }

    [Fact]
    public void Void_Draft_Fails()
    {
        var order = MakeDraft();
        var result = order.Void("mistake");
        Assert.True(result.IsFailure);
        Assert.Equal("SalesOrder.NotConfirmed", result.Error.Code);
    }

    [Fact]
    public void Void_Cancelled_Fails()
    {
        var order = MakeDraft();
        order.Cancel();
        var result = order.Void("mistake");
        Assert.True(result.IsFailure);
        Assert.Equal("SalesOrder.NotConfirmed", result.Error.Code);
    }

    [Fact]
    public void Void_Twice_Fails()
    {
        var order = MakeConfirmed();
        Assert.True(order.Void("mistake").IsSuccess);

        var result = order.Void("again");
        Assert.True(result.IsFailure);
        Assert.Equal("SalesOrder.AlreadyVoided", result.Error.Code);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void Void_WithoutReason_Fails(string? reason)
    {
        var order = MakeConfirmed();
        var result = order.Void(reason!);
        Assert.True(result.IsFailure);
        Assert.Equal("SalesOrder.VoidReasonRequired", result.Error.Code);
        Assert.Equal(SalesOrderStatus.Confirmed, order.Status);
    }

    [Fact]
    public void Void_ReasonTooLong_Fails()
    {
        var order = MakeConfirmed();
        var result = order.Void(new string('x', SalesOrder.MaxVoidReasonLength + 1));
        Assert.True(result.IsFailure);
        Assert.Equal("SalesOrder.VoidReasonTooLong", result.Error.Code);
    }
}
