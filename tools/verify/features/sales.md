# Sales

Customers and orders: take an order, confirm it (which allocates stock FIFO from egg lots),
record payment. The Dashboard's Recent sales list reads the same orders.

## Sub-features

- Customers list and "New customer" (`/customers`).
- New order: a dialog takes the customer and date and creates the draft; then lines
  (product, selling unit, quantity, unit price) with "Add line".
- Draft order, then confirm: allocation decrements stock; an under-stocked confirm is
  refused with the shortfall.
- Record payment: method, amount; "Unpaid only" filter.
- Status vocabulary: Draft, Confirmed, Cancelled, Voided, as dot plus word. The enum also
  has Shipped and Invoiced, which nothing sets today. Payment is separate: the
  Outstanding column, and a "Settled" badge on the order's row in the Orders list when
  it is zero.

## How to get to it (user POV)

Nav: Sales & stock, Sales; the Sales tab on the phone. Route `/sales`; customers at
`/customers`. A Worker has both entries and can manage customers, work on draft
orders, and confirm or cancel them. Outstanding, the Settled badge, Unpaid only and
payments are for Owner, Manager and Sales; voiding a confirmed order or a payment is for
Owner and Manager. The Dashboard's "Review to confirm" link lands here filtered by customer.

## Driving it with Playwright

`sales.spec.ts` drives the whole path "takes an order from new customer through to a
recorded payment" as `castMember("Sales")`. An excerpt of its handles, inside that test:

```ts
await page.goto("/customers");
await page.getByRole("button", { name: tEn("customers:newCustomerButton") }).click();
// fill the dialog, save
await page.goto("/sales");
await page.getByRole("button", { name: tEn("sales:newOrder") }).click();
const orderDialog = page.getByRole("dialog", { name: tEn("sales:newOrder") });
await commitNamedPicker(orderDialog, tEn("sales:customer"), customerName);
await orderDialog.getByLabel(tEn("sales:date")).fill(farmToday(farm.timeZoneId));
await orderDialog.getByRole("button", { name: tEn("sales:newDraftOrder") }).click();
await expect(orderDialog).toBeHidden();
await selectOptionContaining(page.getByLabel(tEn("sales:product")), "Sim Large Eggs");
// quantity and unit price, then
await page.getByRole("button", { name: tEn("sales:addLine") }).click();
// confirm (the button, then the confirm dialog), then
await page.getByRole("button", { name: tEn("sales:recordPayment") }).click();
```

Proof: the order's status walks Draft, then Confirmed; the payment appears in the order's
payments table and its row in the Orders list reads Settled. `sales.spec.ts` asserts
those. It does not open `/stock`: compare the allocated lots there by hand and see them
decremented. `worker-sale-allocation.spec.ts` proves that a restricted Worker's refused
confirm names no grade and no remaining count.

## Gotchas

- Confirming needs stock: on a fresh reset the fixture has lots; after many smoke runs the
  deep grades may be short, and the refusal is a legitimate outcome to assert, not a flake.
- The searchable pickers are paged: `named-entity-picker.spec.ts` shows how a customer on
  page two is reached through search.
- Money is displayed in the farm's currency and locale; assert on the catalog string, not
  on a formatted number typed by hand.
