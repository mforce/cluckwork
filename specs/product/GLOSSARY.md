# Cluckwork glossary — key concepts

Domain concepts as the app uses them. For the full requirements see
[specs.md](./specs.md); for architecture see
[../technical/tech_spec.md](../technical/tech_spec.md).

## Birds & flocks

**Flock** — a group of birds managed as one unit, defined by breed and
*placement date* (the day the birds were placed in the house). Everything else
— production, mortality, sales — hangs off a flock.

**Placement date** — when the flock entered its house. Age (shown in weeks)
counts from here; laying performance is judged against age.

**Initial count** — birds placed on day one. Never changes with deaths; the
*bird ledger* accounts for those.

**Current birds** — `initial count − Σ bird movements`. Computed from the
ledger, never stored.

**Default flock (#646)** — which flock a capture screen opens on. Daily entry
and Water both open on the flock you last recorded against (remembered per
farm, in this browser), falling back to the first *active* flock by name, and
to a depleted one only when the farm has no active flock at all — a farm
between flocks still opens on something rather than an empty picker. The user-assignment dialog deliberately has
**no** default: it grants a user scope over the flock it names, so an
arbitrary preselection would be a permission nobody chose. Archived flocks are
never a default anywhere.

**Bird movement** — one row in the append-only bird ledger. Types:

- **Mortality** — birds that died on their own. Generated automatically when a
  daily entry is submitted; never entered by hand (that would double-count).
- **Cull** — birds deliberately removed alive: spent hens sold at end-of-lay,
  sick birds removed to protect the flock, poor layers. Always positive.
- **Adjustment** — count correction after a recount. May be negative (adds
  birds back). Corrections are always *new* rows — ledger rows are never
  edited or deleted.

**Spent hen** — a hen past her productive laying period (typically ~72–80
weeks); usually culled and sold for meat.

**Flock lifecycle** — `Active → Depleted → Archived` (archive is also allowed
straight from Active for mistake-created flocks):

- **Active** — laying; accepts daily entries and movements for any date.
- **Depleted** — birds are gone. Still visible in lists and history. Accepts
  *backfill* only: entries/movements dated on or before the depletion date
  (the final laying days are often entered late).
- **Archived** — hidden bookkeeping. Gone from pickers and the dashboard,
  visible on the Flocks screen behind a toggle; accepts nothing new. Historic
  data keeps rendering its name.
- **Reactivate** — the undo: a Depleted or Archived flock returns to Active.
  Its lifecycle dates are cleared, so full capture (any date) is restored. A
  flock archived after depletion carries both dates; reactivation clears both.

## Getting around

**Navigation** — where the app's screens live. Above 900px wide they sit in the
aubergine **sidebar**, grouped by job (Overview, Production, Sales & stock,
Insights, Setup, Help). Below 900px — a phone — the sidebar gives way to a
**bottom tab bar**: the four most-used destinations the current role can reach,
plus **More**, which opens a sheet with the complete grouped list. The four
tabs are chosen per role from a fixed priority order (Dashboard, Daily entry,
Stock, Sales, History, …), so Dashboard leads for every role that can reach it.
Both navs are built from one model, so the role gates cannot drift between them.

**Page loading** — the brief **Loading…** state that may appear the first time
a screen opens in the current app version. Only the content pane waits; the
sidebar or bottom navigation stays available. The message disappears when the
screen is ready, and a failed page chunk uses the existing **"Something went
wrong" screen** instead of blanking the app.

**Selected-record inspector (#908)** — on the farm's setup lists (Customers,
Products, Grades, Flocks, Users), clicking or activating a row shows its full
details in a panel docked to the bottom of the list, instead of a popup. The
table above it keeps its own scrolling and comparison columns; the inspector
never covers a row, and the row it is showing stays visibly marked. On a
phone, the table scrolls in both directions within its own bounded area, so it
carries a **Swipe columns ↔ · Scroll rows ↕** hint. Row-action buttons are hidden
from the phone table; select a row to use those actions in the inspector. Wider
screens also show them in the row. On Users, select another user’s row to reach
**password**, **change email**, **flocks**, and **disable** or **enable** in the inspector.
Use **Close inspector** or Escape to clear the selection and return focus to its row.

**Searchable picker (#512)** — the type-to-search control used for flock and
customer name fields app-wide. Typing explores the results without changing
the current choice — the previous committed name/entity stays in effect until
the user picks a new result (Enter or click) or presses **Escape** to cancel
and restore it. Arrow keys move the active option; **Down Arrow** past the
last loaded row requests more results. A long list shows **Load more**; a
failed search or Load more shows **Retry**, which repeats only the failed
operation. A remembered or linked name that the picker's own lookup cannot
resolve (deleted, out of scope, or otherwise inaccessible) shows
**Unavailable** rather than silently falling back to the first search result.

**"Something went wrong" screen** — the error-boundary fallback. If a screen
throws while rendering, the app catches it and shows this — a short message,
**Reload**, and **Back to the dashboard** — instead of unmounting to a blank
page (#138). The screen boundary keeps the nav
shell around it, so the rest of the app stays reachable; a second boundary wraps
the whole app — outside the auth and router providers — for the rarer case where
the shell or that setup itself throws. The error text
sits under a collapsed **Error details** for a support screenshot. It catches
render/lifecycle throws only — event-handler and network failures still surface
as each screen's own inline error.

## Production

**Daily entry** — one flock's production record for one operational day: total
eggs, loss counts (cracked / dirty / discarded), mortality count, and the
graded breakdown of sellable eggs. One entry per flock per day (natural key).

**Capture status (#654)** — whether each active flock has a daily entry for
today. The dashboard's Morning collection shows one row per active flock with
today's eggs and the entry's status, the flocks without an entry first; a row
reading **no entry** is the missed-capture alarm — the loudest element on the
screen — and links to Daily entry for that flock and day. The list is **paged
inside the panel** (#915) — six houses at a time on a phone, eight on a wider
screen — so every house is reachable without leaving the dashboard; nothing
hides behind a link. The progress bar and the "N of M houses in" count are
over every house, never the page on screen. A Voided entry does not count (it
vacated its day, #82); a Draft does (captured, not yet submitted). Depleted
and archived flocks appear only when they do have an entry today. Recent
orders pages the same way, five at a time, fetching each page as it is asked
for. Beside them the dashboard shows the chosen **Lay rate range** — up to a
fortnight, one bar a day, with **Expand** for a month or a quarter — from the
**Production report** (submitted days
only, ending yesterday or earlier — never today, unlike Reports) with the report's own **Hen-day %** for that
window against the window of the same length before it, and stock as one
stacked bar by grade whose total is the Stock screen's.

**Daily entry steps (#134)** — the capture screen is two numbered panes side by
side: **1 Egg counts** and **2 Grading**. Flock and date sit above them as
context, not as a step — they say *which* day is being recorded, not part of
recording it. The two panes reconcile: the **sellable** figure the counts
produce is the target the grades have to hit, so they are placed where both can
be read at once.

The **adjust** dialog (#403) presents the same form: the same two numbered panes
in the same order, the same **Left to grade** chip, the same **steppers**, and
the same **Put all in…** remainder shortcut. So every term defined below for
capture means the same thing when correcting a day, and a correction is read the
way the day was recorded. Only what is genuinely the dialog's own — the reason
field, and the *previously adjusted* note — is particular to it.

What is literally shared is the reconciliation arithmetic and the chip and
remainder controls; each screen still renders its own form and owns its own
state and submission. So the two can drift, and keeping them saying the same
thing is a review obligation, not something the code enforces.

**Condition grade (#396)** — the Cracked and Dirty grades, fed by the Daily
Entry's own **counters** rather than by a hand-typed grade line. A farm may sell
them as separate stock (both are saleable on a new installation) or keep them as
losses by switching either off; **Discarded** is always a loss and is never a
condition grade.

Two things make the binding safe to rename around. The grade carries a fixed
**kind** (`Cracked` / `Dirty`) rather than being matched on its name, so renaming
"Cracked" to "Segunda" does not detach the counter from the grade. And the entry
**snapshots** which grade each counter resolved to at the moment it became
official — so turning a grade off later never rewrites a past day, and turning
one on never invents stock for a day recorded as a loss. Resolution requires the
grade to be **both active and saleable**; anything else records the condition as
a loss.

A condition grade can never be entered as a manual grade line — the server
refuses it, not just the screen. Its counter already produces a lot, so a manual
line naming it would produce a second lot for the same grade on the same day.

**Condition (Reports / History column, #396)** — the eggs a day produced that
became stock **without being hand-graded**: the condition counters above, counted
only where that entry resolved them to a grade. Deliberately shown beside
**Sellable** rather than added into it — Sellable is the hand-graded remainder
and the figure grading counts down to, so the two answer different questions and
are added together to get everything the day produced that can be sold.

**Left to grade (#134)** — grading counts **down** to zero rather than reporting
*graded n of m*. The figure beside the grades is how many sellable eggs are
still unaccounted for; it turns green when the day adds up exactly and red when
the grades overshoot the sellable count. Submitting is blocked unless it reads
**exactly zero** (#394) — short of sellable is refused just as much as over.

**Entry footer (#134)** — both saves sit in a bar pinned to the bottom of the
screen, along with save messages: anything below a pinned bar scrolls underneath
it and is never read. On a phone the two panes stack and scroll away, so the bar
also carries a compressed *n sellable · n left*; on a wider screen both panes are
already visible and repeating it would be noise.

**Steppers (#134)** — every count and grade field has **−** and **+** buttons
either side. Holding one repeats, widening its stride from 1× to 5× to 10× of
the counting unit, so a few hundred eggs takes about a second. Built for the
barn: the browser's own spinner is a ten-pixel target and disappears entirely
on touch.

**Stepper counting unit (#444)** — how much one tap of **−**/**+** counts by
on the Daily Entry screen (and History's adjust dialog): one egg by default,
or one of the farm's **packed units** (e.g. Tray = +30/−30) for a farm that
counts by the tray rather than the egg. Resolved as: the **user's own
preference** (Account screen, follows them across devices) if set, else the
**farm default** (Settings, admin-set), else Individual. The hold-to-repeat
stride multiplies this base, so a held Tray stepper accelerates in trays.
Only units with an **active** eggs-per-unit definition (the same §9.7 catalog
sales use) can be chosen; if a chosen unit is later deactivated, the stepper
quietly falls back to one egg rather than counting by a retired factor.
Typing stays plain numbers — only the guided control counts by units.

The unit is **visible at the point of touch**: when a pack unit is in force
the buttons themselves read **−30 / +30** instead of bare −/+ (and announce
"increase … by 30" to a screen reader), and a caption above the two panes
says which unit is counting and where a tap lands ("Counting by Tray — each
tap moves 30 eggs"). At one egg per tap neither appears — plain icons, no
caption — since "+1" would just restate the default.

A grade's **+** does not stop once the day is fully graded (#443): a farm
that counts the grades before adding them up needs to keep going past
whatever **1 Egg counts** currently says. Grading past the current sellable
figure raises that total to match instead of refusing the tap; it only ever
raises the total, never lowers it, so trimming the total on step 1 never
forces a grade back down. Typing behaves the same way. **Over** is still
reachable, by trimming the total below what is already graded, and it blocks
both saves, not just Submit.

**Put all in… (#134)** — hands the entire remainder to one grade in a single
move, for the commonest last step of the day ("and the rest are Large"). Drag it
onto a grade, or tap it and pick one. Both routes exist deliberately: dragging
is unavailable on a phone and unreachable from a keyboard, so it is never the
only way. It disappears when nothing is left to place.

**Editing draft (#134)** — a badge beside the title when the day being captured
already has a saved **Draft**, so re-opening work in progress is distinguishable
from starting a fresh day.

**Daily entry lifecycle** (#69) — not a straight chain: `ManagerAdjusted` is
re-enterable, `Void` is reachable from `Submitted`, `Locked` **or**
`ManagerAdjusted`, and a Draft cannot be voided at all. The graph is drawn in
[`docs/architecture.md`](../../docs/architecture.md#daily-entry); the states
themselves:

- **Draft** — editable; re-saving the same flock+date updates it in place.
  Nothing downstream exists yet. History links Draft rows straight back to
  the entry form via **edit** (#85) — open to workers, unlike adjust/void.
- **Submitted** — the day is frozen for workers. Submitting *generates* the
  downstream facts atomically: one **egg lot** per grade line (each lot
  carries a `DailyEntryId` link back to its entry), and a **mortality
  movement** if the count is > 0.
- **Locked** — stamped automatically once a submitted entry is strictly
  older than 7 farm-local days (spec §8.1 default; background sweep).
  Locked ≠ untouchable: Owners and Managers can still adjust or void it,
  unless its flock no longer accepts records for that date (archived, or
  depleted before it). Reactivating the flock allows corrections again.
- **ManagerAdjusted** — an admin corrected the totals/grades of a
  submitted or locked entry (reason required). The correction is made in
  the **Daily entry** two-step form itself (#403) — the same panes, chip
  and remainder shortcut described above — so an admin fixing a day works
  the way the day was captured, and the reconciliation feedback is the
  same feedback rather than a second interpretation of it. An adjustment
  has no draft state of its own, so it is held to the same **exact
  reconciliation** as submit (#394): the corrected grades must sum to
  exactly the corrected sellable count, with no partial-save escape
  hatch. The correction
  reconciles the entry's egg lots in the same transaction — grown, shrunk,
  added, or emptied — but **never below what a lot already sold**, and
  appends a compensating bird movement for any mortality change. The
  replaced values are kept as an audit snapshot on the entry until the audit
  log lands. Adjusting again is allowed; each adjust snapshots what it
  replaced.
- **Voided** — an admin undid the whole entry (reason required): every lot
  it generated is emptied (refused if any of its eggs were sold), the
  day's mortality is reversed by a compensating movement, and the entry is
  preserved as Voided. Mirrors the sales void (#60): compensating rows,
  never deletions. Voiding **vacates the day** (#82): the same
  house/flock/date can be recorded again as a fresh entry — the natural-key
  uniqueness is enforced only across live (non-voided) entries. Entries
  submitted before lot-to-entry tracking existed can't prove which lots are
  theirs and refuse adjust/void.

**Sellable cap** — graded quantities must fit in
`total − cracked − dirty − discarded`. You cannot grade more eggs than
survived the day. This is the only rule a **Draft** enforces — a draft may be
graded partially, or not at all, and still be saved. The capture screen keeps
the two sides from colliding on its own (#443), because grading past the
current total raises the total to match, so this cap is normally satisfied by
construction rather than by refusing input. It still applies: trimming the
total below an already-graded sum reaches it, and both saves are blocked (the
same **Left to grade** chip turns **over**) until the numbers agree again.

**Grade reconciliation (#394)** — **Submit**, and **saving an adjustment**
(which has no draft state of its own to leave incomplete), both go further
than the sellable cap above: the grade lines must sum to *exactly*
`total − cracked − dirty − discarded`, not merely fit within it. Zero
sellable eggs validly reconciles to zero grade lines — a day where every
egg was lost needs no grading to submit. Short of sellable and over
sellable are refused the same way, at both the domain and the API layer,
so a direct API caller cannot bypass it any more than the SPA can. This
closes the gap where an ungraded, no-loss day could submit cleanly and
silently produce zero stock for real production.

## Grading & stock

**Egg grade** — a per-farm grading bucket (spec §9.1). The seeded defaults are
sizes (Small/Medium/Large/Jumbo), qualities (Seconds/Cracked/Dirty/Soft
Shell), and custom buckets (Discarded/Internal Use), but the catalog is fully
user-managed. `gradeType` (Size/Quality/Custom) records which axis a bucket
is on and is immutable after creation.

**Low-stock floor (#911)** — an optional per-grade warning point, in eggs,
stored on the grade itself so a renamed grade keeps it and a deactivated grade
takes it out of service. Only an Owner sets or clears one (farm configuration,
#729); Managers and below read it. `GET /stock` reports the floor beside each
grade's balance and flags the grade below it. A floored grade appears on Stock
even with no egg lots at all, at a zero balance, because an empty grade is the
case the floor exists for; a deactivated grade keeps its stock row but its floor
is out of service until it is active again. The comparison is **available** alone —
restricted eggs exist but cannot be sold, so counting them would hide a grade
with nothing left to sell. Stock shows a band, a labelled mark and the
shortfall; the Dashboard's morning brief states the fact and its stock ledger
marks the row. A grade with no floor never warns. A floor of zero is a real
setting and not a stand-in for "unset": the comparison is `Available < floor`,
so zero never warns.

**Egg movement ledger (#101)** — every change to a lot's available quantity
is an explicit, append-only signed row (spec §9.4): `Production` when a
submitted entry creates the lot, `Sale` per confirmed allocation, `Void` when
a sale or entry void returns/vacates eggs, `Adjustment` for manager
corrections, and `Discard` / `InternalUse` / `Reconciliation` for stock
write-offs (see below). Written in the same transaction as the lot change, so
the cached `QuantityAvailable` always equals the sum of the lot's movements —
the tech-spec rule that cached balances must be rebuildable from ledgers.

**Stock write-off (#406)** — an Owner/Manager correction that removes lost
eggs from a specific lot (breakage, spoilage, theft → `Discard`; farm
consumption → `InternalUse`) or applies a recount (`Reconciliation`, which
alone may also add eggs back), with a required reason. It moves only the
lot's available quantity — the daily entry's production figures and hen-day %
are never restated, which is what separates it from a daily-entry adjustment.
Available is floored at zero — a write-off can never consume eggs already
sold — and a positive recount is capped at the lot's cumulative write-off
total (never at raw production: eggs allocated to a confirmed order must not
read as headroom, or they'd be sold twice). A recount beyond that means
production or a sale is wrong, which have their own paths. Withdrawal
restriction does not block a write-off — restricted eggs spoil too, and
removing stock is the safe direction.

**Saleable** — grades flagged saleable can receive graded production and be
sold on orders. Non-saleable grades are bookkeeping buckets — losses are
captured by the daily entry's counters, not grade lines. Names are unique per
farm, case-insensitively.

**Product (#97)** — what the farm sells (spec §10.1). Phase 1 supports egg
products only: each maps to exactly one egg grade (sales will draw from that
grade's lots), carries a selling unit (dozen/tray/carton/…), an optional
default price, and a currency snapshotted from the account at creation. The
product type is immutable; deactivation hides a product from pickers while
history keeps it. Names are unique per account, case-insensitively.

**Packed unit (egg unit conversion) (#97)** — how many individual eggs a
selling unit holds (spec §9.7). No fixed factors: a carton is 12, 18, or 30
eggs depending on the market, so each account defines its own (defaults:
dozen 12, flat/tray 30, carton 12, case 360; individual is always 1 and
immutable). Sales lines will snapshot the factor at line creation — redefining
a unit never reinterprets recorded orders.

The unit is visible at the point of entry (#445): a sales line's quantity
counts *units, not eggs*, so the add-line form names the unit in the quantity
label ("Quantity (tray)"), previews the resulting egg count live while typing
("= 60 eggs"), and shows the unit size on the product picker option ("(30
eggs/tray)") — typing the egg total where the unit count belongs (a 30×
oversale) is visible before the line is added, and the eggs column tracks an
inline quantity edit the same way.

**Deactivated grade** — removed from capture and order pickers; existing
stock stays counted and order lines added before deactivation can still
confirm, but the grade cannot go on *new* order lines (`AddOrderItem`
rejects inactive grades) — reactivate to sell remaining stock. History keeps
resolving the name. Grades are never hard-deleted (historic rows reference
them forever).

**Egg lot** — a batch of sellable eggs: flock + production date + grade +
quantity. Created only by submitting a daily entry. Stock is the sum of lots'
available quantities per grade.

**FIFO allocation** — confirming a sale draws eggs from the *oldest* lots of
that grade first, under a pessimistic row lock so two sales can never
allocate the same physical eggs.

**Withdrawal restriction** — a lot flagged `RestrictedUntil` a date (bird
medication withholding periods). Restricted quantities show in stock but are
blocked from sale until the date passes. **Schema + enforcement only today:
no production path sets a restriction yet** — that arrives with medication
tracking (spec §13). Until then the system does not enforce withdrawal times.

## Feed & inventory

**Inventory item** — a catalog entry (spec §12.1): what a thing is, its
category (Feed/Supplement/Additive/Medication/…), and its **unit of
measure**. All categories support purchases, stock, and corrections; only
*flock feed usage* is limited to Feed/Supplement/Additive. The unit locks
once stock has been received — recorded quantities must never be silently
reinterpreted in a different unit. Names are unique per farm,
case-insensitively; items deactivate rather than delete (deactivation blocks
new purchases; remaining stock can still be used up). On phones the six-column
table becomes two lines per item, name and on hand over category, cost and
`Inactive`; tapping one opens its details, which carry the item's open-lot
count and its **edit**, **deactivate** and **open** actions.

**Inventory lot** — a received batch of an item: received date, quantity,
per-lot unit cost, optional supplier lot number/expiry. Created by recording
a **purchase**. Stock on hand for an item = the sum of its lots' remaining
quantities. Quantities are decimals (feed is weighed, not counted).

**Inventory movement ledger** — append-only audit trail (spec §12.3): every
purchase, usage, adjustment, and discard is a row with a signed quantity.
Rows are never edited or deleted — mistakes get a *compensating* row. Lots
hold the balance; the ledger explains it.

**Feed usage** — a feeding event: flock + date + item + quantity. Draws down
the item's lots **oldest first (FIFO)**, only from lots that existed on the
usage date, and records an estimated cost from the actual lots consumed
(feed-cost KPIs, spec §19). Usage records are create-only; only
Feed/Supplement/Additive items can be fed to a flock. Same lifecycle rule as
production: depleted flocks accept backfill up to their depletion date,
archived never.

Recorded on the **Feed page** (#446) — its own capture form plus the feed
history (filterable, paginated, with per-row estimated cost). On phones,
**Log feed** opens the form and tapping a two-line row opens its details;
an item's Inventory panel deep-links there with that item preselected. Each feed and
water record also carries a **daily-entry link**: the non-voided daily entry
that existed for the same flock's (farm, house, flock, date) *at the moment
of recording*, or nothing if the day's entry didn't exist yet. The link is
best-effort provenance — it is never backfilled when the entry arrives
later, never changed by a water correction, and a later void of the entry
does not clear it. Flock + date remains the authoritative way the app joins
feed/water to a day (the Daily Entry page's own summary strip joins that
way), so an empty link never hides a record.

**Adjustment / Discard** — the correction path for stock: a signed ledger row
against a specific lot (reason required). Negative fixes an over-entered
purchase or writes off spoiled feed (Discard); positive undoes an
over-recorded usage, capped at the lot's received quantity — genuinely new
stock is a purchase, not an adjustment. A lot can never go below what's
already been consumed.

**Water usage** — water consumed by a flock on a day (spec §12.5): direct
quantity in L/gal, or derived from meter start/end readings (the delta; when
both quantity and meters are given they must agree). No inventory behind
water, so records are **editable in place** (Version-guarded) rather than
corrected via compensating rows — the one create-then-edit record type.
Flock and date are fixed after creation. Same lifecycle gate as production
and feed. On phones, **Log water** opens the form and tapping a two-line
row opens its details and correction action.

## Sales

**Customer** — name + phone required; email/address/note optional, all
**editable in place** after creation via `PUT /customers/{id}` (Version-guarded
optimistic concurrency, shipped #625) — no delete/archive/deactivate, no
duplicate merge. Payments and outstanding balances arrived with #89
(spec §10.11). A
customer's name on the Customers page and on the dashboard is a link into
Sales, filtered to that customer's orders via a canonical `customerId` URL
parameter (#512).

**Sales order lifecycle** — `Draft → Confirmed → Voided` (or `Draft →
Cancelled`): drafts are fully editable (add/edit/remove lines, cancel);
**confirming** allocates stock FIFO. A mistaken confirm is undone by
**voiding** — never by editing a confirmed order. (`Shipped`/`Invoiced`
exist in the status enum for later phases; nothing sets them yet, and only
`Confirmed` orders can be voided.)

Closing the order panel only hides it; it does not cancel the order. The panel
stays closed even if an earlier open finishes loading. Use **open** again to
view the order (#712).

On phones the nine-column Orders list becomes two lines per order — date,
customer and total over status, outstanding, discount and reference — and the
filter bar becomes three chips opening one **Filters** dialog. Tapping a row
opens a read-only peek carrying the columns the two lines drop, plus **Audit
history** and **open**. The order workspace behind **open** is the same one a
desktop reaches, Confirm, Cancel, Void and Record payment included.

A live line editor belongs to an existing line on the open Draft order. Fresh
order data ends editing when the order changes, leaves Draft, or loses the line.
Clean inputs follow the fetched values. Unsaved inputs remain visible; if the
fetched quantity or price differs from the edit-start values, Save is blocked.
**Reload line** replaces both inputs with the latest fetched values and permits
editing again. This reacts to observed data, not changes made after the last
fetch; it does not add server-side concurrent-edit detection (#713).

**Previous period (#1300)** — the same number of calendar days immediately before
the selected report range, ending the day before it starts. Headline rates show
percentage-point differences; counts and money show (current − previous) ÷
|previous| × 100. Zero or missing previous values show no comparison. A failed
previous-period read leaves current figures visible without changes.

**Eggs sold (#1296)** — individual eggs on the period's **confirmed** orders:
the sum of each **Sales line**'s `quantity_base`, where
`quantity_base = quantity × base_unit_factor`, on egg lines only. The Reports
page's Money tab shows the total next to Revenue and a split by grade;
voided and draft orders, out-of-range orders, and non-egg lines never count.

**Feed cost per dozen (#1298)** — Σ `FeedUsage.EstimatedCost` with `Date` in
the report range, over the eggs the production report counts (official entries
only), × 12. Returned in minor units with the report's currency and rounded to
a whole minor unit, midpoint to even; a range with no eggs has no value (a
dash). Feed taken from a lot with no unit cost adds zero, so the figure can
read low. Shown in the Money tab next to Expenses and profit.

**Worker sale allocation policy (#612)** — one farm setting deciding how a
restricted plain **Worker's** confirmation may draw stock: `AssignedFlocksOnly`
(default for every farm) tries the worker's own assigned flocks first, and
only if that falls short does it check whether the farm's full FIFO stock
would have covered the sale — returning a distinct, generic 422
(`EggLot.AssignedFlocksInsufficientStock`) when it would, so the sale is
refused without revealing what stock exists outside the worker's flocks.
`AllFarmFlocks` is an explicit Owner opt-in restoring farm-wide
allocation for restricted Workers too. Owner, Manager, and Sales
confirmations are always farm-wide regardless of this setting (Read-only
cannot confirm a sale at all, so it is not part of this list) — only a plain
Worker with concrete flock assignments (not zero rows, not a farm-wide row)
is ever affected. A restricted Worker never sees the detailed grade/quantity
422 on insufficient stock, even under `AllFarmFlocks`, and its distinct
`EggLot.AssignedFlocksInsufficientStock` copy tells them an Owner can
enable selling from other flocks in Farm settings, without naming which
flock or how much is short. The FIFO lock/query itself never changes shape
or runs twice; the policy only decides which already-locked lots the plan
tries first.

**Sales line (#99)** — sells a **product** in a packed unit. At line creation
the line snapshots the product type, the grade the product mapped to, and the
unit's eggs-per-unit factor (`base_unit_factor`, spec §10.5/§9.7); `quantity`
is selling units and always a whole number — the add/edit-line controls
reject a fractional value before sending, and a direct API request gets a
stable validation response rather than a raw JSON-binding error (#398) —
while `quantity_base = quantity × factor` is individual eggs; allocation and
the stock guard run on `quantity_base`. Re-pointing a product's grade or
redefining a packed unit only affects future lines, never recorded ones.
Price is per selling unit (decimal money, stored as integer minor units),
prefilled from the product's default scaled to the line's unit (#1160) and
editable per line.

**List price (#720)** — a **sales line's** product's default price as it stood
the moment the line was added, scaled to the line's unit and rounded UP to the
currency's smallest unit (#1160): a product at $0.45 per egg lists at $13.50 on
a tray line, and one at $13.00 a tray lists at $0.44 on a per-egg line, so a
positive price never scales to zero. It is
snapshotted onto the line in **minor units of
the order's currency** — not literally cents, though the spec column is named
`list_unit_price_cents` (spec §10.5, that section's own `_cents` naming
convention throughout; the persisted/API name is `ListUnitPriceMinorUnits`) —
so a later catalogue re-price can never reinterpret a recorded order.
Recorded only when the product's currency code and minor unit both match the
order's — otherwise `null`. For a line the application wrote, that `null`
means "no comparable list price," a real answer distinct from missing data;
for a line the #720 backfill relabelled, it means only that the line predates
the column, which *is* missing data. `list_price_basis` below is what tells
the two apart. Adding a line refuses (`SalesOrder.ListPriceChanged`) only
when the caller states what list price it last saw and that no longer
matches the catalogue's current one: the SPA states it whenever the selected
product is still in its current product list — including stating that it saw
no list price at all — but sends neither field once that product has dropped
out of the list, and a raw API caller or either seeder that passes no
expectation is deliberately unaffected by a catalogue move.

A `null` list price now carries a recorded reason (`list_price_basis`): the
product had no default price, the denominations did not match, or the line
predates this pair of columns entirely. It ships on the **JSON read API**
(`SalesOrderItemResponse`) by name since #773 — on both sales routes, which
share one mapper — so the **screen** renders two labels rather than one:
*No list price* for the two recorded facts, *List price not recorded* for a
pre-dating line. The **Admin-only CSV export** carries the basis by name too.
That last reason is distinguishable from the first two on purpose — a
pre-migration line's `null` means *we do not know* whether it was discounted,
while the other two are recorded facts that no discount is computable at all.
#727 gates an Owner/Manager approval on that difference.

**Discount (#720, #723, #724)** — a *derived* amount at two levels, computed
for display only and never stored. **Per line:** the gap between a **sales
line's** **list price** and what it actually sold for. **Per order:** the sum
of those below-list line amounts, with a percent taken over the *list value of
the order's comparable lines* — every line that HAS a list price, including
lines sold at or above it, since each contributed list value. An above-list
line therefore sits in the denominator and never nets against the amount. An
order that HAS lines, none of which carries a list price, never reads as a
clean zero. It says one of two things: that no line has a list price, or —
when **every** one of its lines predates list-price capture — that the order
predates capture and its discount was never recordable. One line that
genuinely had no comparable price is enough to make that second claim false
of the order. An order in which **some** line has none reports that its
figure covers only part of the order. An order with no lines at all is not
unknown — there is nothing to measure — and reads as an em dash in the Orders
list, with no discount line shown on the order panel. Both are a different number from
`sales_orders.discount_cents` (spec §10.4), which is an *entered*,
*order-level* amount a seller applies manually to the whole order — the two
share a name and nothing else.

**Discount reason (#721)** — why an order was allowed to sell below **list
price**: one of *Volume*, *Damaged stock*, *Long-standing customer*, *Manager
approved* or *Other*, with a note that is optional for the first four and
required for *Other*. Recorded on the **sales order**, not the line, and only at
**confirm** — an order with at least one below-list line cannot be confirmed
without one, and an order with none is refused if one is supplied, so the field
never claims a discount that was not given. Stored by name, so reordering the
list can never relabel a past order, and carried in the Admin-only CSV export.
No backfill: an order confirmed before this shipped has no reason, which reads
as *not recorded*, never as *no discount*.

**Discount ceiling (#727)** — the most a farm lets a *Sales* user or *Worker*
take off a **sales line's** **list price**, set in **Farm settings** by an
Owner. Measured **per line**, never against the order total, so it
cannot be evaded by padding an order with at-list lines, and *exactly* at the
ceiling is allowed. A farm that sets none has no ceiling, and **blank and zero
are different settings**: zero means *give nothing away*. Above it the seller
is refused at **confirm**, the order stays a **draft**, and the refusal names
the offending line by **egg grade** — an Owner or Manager confirms the same
order untouched, with no approval queue and nothing to request. A line whose
**list price basis** says the discount is *not computable* cannot breach the
ceiling; one that says the list price is simply *unknown* (a line predating
those columns) is refused for a ceiling-bound seller, because an unmeasured
discount is not a measured zero.

**Above list (#720)** — the state where a **sales line** sold for more than
its **list price**. Shown next to the List price and Discount columns on the
order line table; a line at exactly list price shows an em dash instead of a
discount, and a line with no comparable list price shows neither.

**Void** — undo of a mistaken confirm (requires a reason): the allocated
quantities return to the *exact* egg lots they were drawn from (recorded at
confirm as lot-level allocations), preserving FIFO order and any withdrawal
restriction. The order stays listed as `Voided` with its lines and total —
this is not returns processing for delivered goods.

**Money** — stored as integer *minor units* plus a currency code snapshotted
from the account onto each order (JPY has 0 decimals, USD 2 — the snapshot
records that too). Totals are recalculated from lines on every mutation,
never incrementally patched.

**Audit log (#93)** — append-only record of every corrective, destructive,
or configuration change (the admin-gated action set): actor (user id +
email snapshot), UTC timestamp, action code, entity reference, the reason
where the command carried one, and a small details payload. Domain data,
not telemetry (tech spec): written **in the same transaction** as the
change — a rollback erases the event with the change, and there is no
update or delete surface anywhere. Admin-only viewer at /audit. The Record
type filter shows only events for the selected record type and narrows the
Action choices. From and To limit results to the selected UTC days. The
entity-local snapshots (`AdjustedFromJson` etc.) remain — they are the
record's own history; the audit log is the cross-cutting trail.

**Every event names an actor, and nothing can write one that does not (#500).**
For a request that is the signed-in person. For the offline operator verbs,
which have no human by design, it is one of seven explicit **system actors** —
`(bootstrap-admin)` for the default farm's first Owner, `(break-glass)` for a
`recover-admin` password reset, `(suspend-account)` and `(reactivate-account)`
for farm lifecycle changes, `(provision-account)` for a new farm and its first
Owner, `(clear-passkeys)` for removing passkeys before passkeys are turned off
or the site moves to a new address (#1284), and `(rename-account)` for a change
to a farm's code (#732) — chosen
deliberately rather than defaulted. An
event whose actor was never resolved is refused outright, so a record can never
be filed with no author at all. Sample data is held to the same rule: a **demo**
farm's records are signed by its Owner, and a **simulation** farm's by the member
of staff who would really have made them — workers record the eggs, sales staff
book the orders.

**Record history (#494)** — the "Created by … / Last changed by …" column on
the Flocks, Egg grades, Daily entry history, Sales and Expenses tables. Not a
stored field: it is **derived from the audit log**. Creation is the record's
`*.Create` event — identified by the action, never by being first on the trail,
because two events can share an instant and their order is then unknowable.
Creation is an audited action for all five (`Flock.Create` and siblings).

The last change is the latest event that is neither that creation **nor a
promotion by the person who created it**. A *promotion* is the action that turns
a draft into the official record — `DailyEntry.Submit` and `SalesOrder.Confirm`,
the two moments that mint or allocate stock. That exception is what makes the
common case read correctly: saving a daily entry and submitting it are two events
but one act, so a farmhand who writes the day's numbers and makes them official —
changing nothing in between — is shown as the creator with no change against
them. When somebody *else* submits the draft, that submit is a real change and
both people are named, which is the accountability the submit step exists for.

Suppressing the promoter's *name* must not lose the promotion's *time*, so the
column also carries **when** the record became official — "Submitted …" on a
daily entry, "Confirmed …" on a sales order — shown whoever did it. That instant
is when stock is minted or allocated, and it lives nowhere else on the record's
own page: a daily entry stores no submission timestamp of its own, only
`LockedAtUtc`. Blank for a draft awaiting promotion, and absent entirely on
flocks, egg grades and expenses, which have no promotion step.

The exception covers **drafting** — the creator's own edits to their own draft,
and the promotion that ends it — and nothing else. Correcting a locked entry
always shows, including when the corrector created it. So does **cancelling** a
draft order: `SalesOrder.Cancel` kills the record rather than making it official,
so cancelling your own order stays a reportable change. It is keyed on the action
*and* the actor together, which is why the same draft edit is hidden for the
person who created the record and shown for anybody else.

Editing a draft **is** recorded, even though it alters no stock, because it is
the only thing binding a person to the numbers: without it, someone who rewrites
a colleague's draft before submit leaves no trace and the submitter is credited
with their work. The rule above keeps that quiet in the ordinary case. Your own
edits to your own draft are part of writing it, hidden along with your own
submit, so only a **different** person's edit surfaces as a change.

That hiding stops the moment the draft stops being yours alone. **Once somebody
else has edited it, your own later edits are shown too** — because by then they
are the answer to "whose numbers are these". Hiding them named the colleague
whose work you overwrote and dated the record to an edit that no longer exists
in it, while the numbers that went into stock were yours. Your own *promotion*
stays hidden even here: it has its own "Submitted …" line, and repeating it as
the last change would say that making a record official changed it.

Two further consequences follow from being derived rather than stored. A record
created **before #494** has no creation event and is **never backfilled**, so it
shows no "created by" line — but that half is independent of the rest: if it has
since been changed, that change still shows, with the created line simply absent.
The column is entirely blank only for a record with nothing on the trail at all.
And who can see it is exactly who could already read the record — it adds
no gate of its own, so a worker reading their own daily entry also sees which
manager corrected it. The actor is shown as the plain **email snapshot** the
audit log already keeps, deliberately not a live-joined name: a later rename or
disable must not rewrite what old history displays. Distinct from the audit
log's own admin-only viewer at /audit, which is the full cross-cutting trail —
this is the one-line summary on the record's own page.

**Entity-scoped audit history (#493)** — the bridge between the two. An
"Audit history" link on a record's own screen (the same Flocks, Egg grades,
Daily entry history, Sales and Expenses tables #494's summary covers) opens
the admin-only /audit viewer pre-filtered to that one record (`?entityId=<id>`),
over the endpoint's own server-side `entityId` filter. Not a new surface: same viewer, same
admin gate, same action-type filter — just scoped. Distinct from the
record-history summary above in the same way the summary itself is distinct
from the full log: the summary is two points (created, last changed), the
scoped view is every event on the record, in order.

Egg lots get the **narrower** "Adjustment history" link instead, deliberately
labeled differently. The only audit action ever written against an egg lot's
own entity id is a manual write-off or recount (`EggLot.Movement`) — creation
is recorded against the daily entry that produced the lot, allocation and
restoration against the sales order, never against the lot itself. Labeling
this link "Audit history" like the other five would promise a full lifecycle
the data can't deliver: a normal, never-adjusted lot shows nothing at all
under that scope. "Adjustment history" says exactly what it shows.

**Record-type filter (#520)** — a second dropdown on the /audit viewer,
ahead of the existing action filter. Picking a record type (Flock, Sales
order, User, …) sends `entityType` to `GET /api/v1/audit`, which shows only
events for that type. It also narrows the action dropdown to actions recorded
against that type. The mapping from action to type is read off the server's
audit-write call sites, not the action code's own "Entity.Verb" prefix — the four
`Account.Set/RemoveLogo/Banner` actions are prefixed `Account` but recorded
against `FarmLogo`, a row shared by both the logo and the banner.

**Clearing filters (#679)** — both filtered lists that can be narrowed while
still showing rows carry a **Clear filters** control in the filter row itself,
not only inside the zero-rows empty state. On the /audit
viewer it resets every narrowing control (record type, action, from, to, and the
connected-app filters) in one write, and deliberately **keeps the `entityId` scope**: that scope is where
the view was opened from — a record's own "Audit history" link — not a filter
the admin set on this screen, so clearing it would silently widen the page from
one record to the whole farm. The empty state stays a plain sentence with no
action (#655).

**Connected app (#788, #800)** — an outside app, such as an AI assistant, that a
person on the farm approved to act for them through OAuth. OAuth calls it a
client; the UI always says **Connected apps**. It acts with that person's role
and flock scope, never more, so the person stays the actor on every audit event
(#500). The event also records the app's OAuth client id and its name, copied
when the person approved it and kept after the app is disconnected or removed.
The name is self-chosen at registration, so it describes the app rather than
proving who made it, and it renders as plain text. The /audit viewer shows the
person on every event's second line, adds a plug icon and "via" with the app's
name when an app acted, offers an **Only actions through connected apps**
checkbox, and puts a **Show only** button for that app inside the event. See
**Disconnecting an app** for where people and the Owner see and end connections.

An AI app connects to the farm's MCP address, which is Cluckwork's own address
followed by `/mcp` (#806). From there it finds the sign-in and the consent
screen. A tool is open to it only when both the person's role and the
permissions they allowed cover it (#807, #808, #809). **Read farm data**
(`farm:read`) covers the reads. `cluckwork_list_flocks`, `cluckwork_read_stock`,
`cluckwork_list_egg_lots`, `cluckwork_list_egg_lot_movements` and
`cluckwork_list_daily_entries` read flocks, stock per grade, egg lots, one lot's
movements and daily entries, for every role. `cluckwork_list_customers` and
`cluckwork_list_sales_orders` read customers and orders with their lines, for
every role but Read-only; only Owner, Manager and Sales see what a confirmed
order still owes. `cluckwork_list_order_payments` and
`cluckwork_list_customer_balances` read one order's payments and what each
customer owes, for Owner, Manager and Sales. Amounts carry their currency code.
**Record daily entries** (`daily-entries:write`) covers one tool,
`cluckwork_record_daily_entry`, for Owner, Manager and Worker. It records one
flock's day as a **Draft**. Recording the same flock and day again replaces the
draft's numbers, and a submitted entry cannot be changed. The eggs reach stock
only when the draft is submitted. **Submit daily entries** (`daily-entries:submit`)
covers `cluckwork_submit_daily_entry`, for the same roles: it submits a draft,
named by its id or by flock and date, exactly as **Submit day** does, and refuses
one that is already submitted (#1311). **Record farm operations**
(`operations:write`) covers `cluckwork_record_feed_usage`,
`cluckwork_record_water_usage` and `cluckwork_record_inventory_purchase`, for
Owner, Manager and Worker; **Record expenses** (`expenses:write`) covers
`cluckwork_record_expense`, for Owner and Manager (#1313). Items and expense
categories are named as the app's pickers offer them: an active one, by its exact
name ignoring case, or any one by its id. These records have no draft. They take
effect at once, as the app's own buttons do, and each reply names the screen and
control where an Owner or Manager corrects it. Notes, lot numbers and expense
descriptions an app sends are saved and never returned to it. Feed use, water use
and purchases now write an audit event, through the app or not, so each names who
recorded it. The app sends an idempotency
key with each recording, a label it picks for that one recording. Sending the
recording again with the same label within 48 hours of a successful recording
returns the first answer and records nothing new; the same label with different
numbers is refused. The key is kept for at least 48 hours, after which it may be
forgotten, so an older resend may record again; the app should check the current
draft first. Keys belong to
the person, so two people's apps never collide. A Worker with assigned flocks
reads and records only those flocks, as in the app, and any other flock reads
as not found. A shared flock name is refused with each flock's id, and the app
then uses the id.

Every read returns 50 rows unless the app asks for more, at most 100, and says
whether more remain and where to continue. No tool returns text a farm user
typed beyond names (#792). Flock, grade and customer names come through. Breed,
notes, payment references, discount notes, void, adjust and movement reasons, and a
customer's phone, email and address do not. A tool that the role or the
permissions do not cover is not listed, and calling it is refused. While the
Owner's **Allow connected apps** switch is off, every call is refused with
**Connected apps are off**; nothing is disconnected, so the app works again once
the switch is back on. After **Disconnect**, a password change or reset, or a
change to the person's email or role, the app is refused, leaves **Connected
apps**, and must send the person through the consent screen again (#1229). A tool
missing because of the role stays missing after reconnecting. A tool missing
because of a permission appears once the person reconnects and allows it.

**Hen-day % (#91, #780)** — eggs collected ÷ **recorded** hen-days × 100
(spec §19.3, amended by #780). A hen-day is one bird alive for one day; the
day's bird count comes from the bird ledger (placements + movements); every
movement takes effect from the next day. The
production report shows it per day, per flock (#1299 — each flock's rows over
its own recorded hen-days), and for the whole period (period eggs ÷
period recorded hen-days — not an average of daily percentages).

The denominator counts only the houses that **recorded** the day (#780). A
house that filed nothing produced no eggs the report can see, so counting
its birds as exposure states a lay rate nothing supports: a day nobody
recorded read as 0%, and a day one house of three missed read as a collapse
in output. The **Hen-days** column keeps its full meaning — every bird
alive, recorded or not — and the gap between it and the recorded exposure
is exactly what is missing. A day nobody recorded has **no** percentage,
not 0.

A flock files against a date, and the bird ledger decides separately whether
that flock was live on it and how many birds it held. The two disagree at a
lifecycle boundary — an entry filed on the day after depletion, a placement
date corrected forward past entries that already exist, a mistyped mortality
that removes more birds than were placed. **The rate's numerator is
restricted to exactly the flocks whose birds are in its denominator**, so a
flock in any of those states keeps its eggs in the day's egg total and out
of the rate. Without that restriction the two exclusions compounded and a
farm laying 80% was reported at 160%.

The report therefore carries **Rated eggs** beside **Recorded hen-days** —
the percentage's own numerator and denominator — so the figure can be
reproduced rather than taken on trust. They equal the day's eggs and its
hen-days on any ordinary day; a gap means a filing and the bird ledger
disagree about that date.

A figure **above 100%** cannot be a real lay rate — a hen lays at most one egg
a day. It means the flock filed more eggs on that date than the bird ledger
holds for it: a mistyped count, a mortality entered against the wrong flock,
or birds added that same day, because every movement takes effect from the
**next** day (the #92 convention; a same-day rule for additions was tried in
#959 and reverted because it inflated exposure on a corrected day and
double-counted paired transfers). Reports and the Dashboard's Lay rate card
show the figure as computed and **flag** it (#943) rather than capping it at
100: a capped number would no longer reproduce from Rated eggs ÷ Recorded
hen-days, and would hide what the farm needs to check.

**Partly recorded day (#780)** — a date where at least one flock filed an
official entry and at least one did not. Its egg total is a **floor**, not
the day's output, so the Dashboard's 14-day strip draws it hatched and
leaves it out of that panel's Peak and Avg; hen-day % still rates it on the
flocks that did file, so a missing flock lowers what the figure is measured
over rather than the figure itself. Distinct from a day nobody recorded,
which has no figure at all.

**Lay rate strip scale (#916, #914)** — Peak scales every bar to the largest
**complete** day's total when the window has one. When it does not — every
recorded day in the window is partial — Peak falls back to the largest
**partial** day's total instead, and the caption says "partial days only" so
the bars are never read as full-farm output. A window with no recorded day at
all has no Peak and draws every bar at the 2% floor's absence (nothing to
scale against). The Avg line never falls back: it stays complete-day-only in
every case, because averaging a floor understates whatever the missing houses
would have added.

**Lay rate range (#914)** — the window the Dashboard's Lay rate card plots:
the last **7** or **14** finished days, or a **custom range** entered as two
plain dates and capped at **14 days**. The card draws **one bar per day** and
nothing coarser, so a longer range is refused in the form rather than redrawn
at another scale — 14 days is what the strip holds at a readable width (22px
slots and 2px gaps in the phone card's 342px of plot). The window always ends
on the farm's yesterday or earlier, because the card counts submitted days
only, and a hairline marks each seven-day boundary inside it. The choice is
remembered per device and per farm. The hen-day figure below always compares
the chosen window against the window of the same length before it. Longer
ranges live in the **Expanded lay rate chart** below.

**Expanded lay rate chart (#941)** — the **Expand** control on the Lay rate
card opens the same chart on a full screen, framed like the post-login brand
splash and following the app theme. There the window is the last **30**
finished days or a custom span of up to **365** (#1161), kept in its own memory so
opening it never moves the card's own window. Above the daily bars sits a map
of the whole range with a box marking the days on screen; the bars are a
native horizontal scroll region, so scrolling or swiping them moves the box,
and pressing the map scrolls the window there. The pager buttons, Page Up and
Page Down move the window without moving the selection, and the strip keeps
its one tab stop and arrow keys. A range whose **22px** slots fit the window
stretches to fill it from the axis to the right edge, each bar capped at
40px; a longer range keeps the 22px slots and scrolls, opening on the newest
day at the right edge (#1161). Whether it fits is decided from that layout —
days times the slot against the region's width — never from a measured
`scrollWidth`, so the date rule's overhanging end label cannot light an edge
cue on a chart hiding nothing. **Back to
dashboard** or Escape closes it and returns focus to Expand.

**Lay rate flock scope (#916)** — the Dashboard's Lay rate card reads one
scope: **All flocks** (every flock the signed-in user can see) or one
selected flock, chosen from a searchable picker. The scope applies to the
whole card together — the strip, completeness, the complete-day average, and
both hen-day comparison periods — never to only part of it, and the figures
come from a server-scoped report, never from filtering the farm-wide one in
the browser. With exactly one accessible flock the card shows that flock's
name as plain text instead of a picker, and its figures equal choosing that
same flock from a longer list. Other Dashboard panels do not follow this
scope.

**Production report (#91)** — per-day official production over a range
(Draft entries aren't submitted, Voided ones vacated their day — neither
counts): eggs, losses, sellable, deaths, hen-day %, sellable %, egg loss %,
period totals, grade breakdown. Open to workers — it is their own recorded
work.

**Sellable % (#1297)** — the period's eggs that became stock — hand-graded
sellable eggs plus the cracked and dirty eggs that resolved to a grade — over
total eggs collected, × 100. It follows the Cracked and Dirty grades'
**saleable** setting captured at submit time, so changing the checkbox never
rewrites a past day. Together with **Egg loss %** it adds up to 100.

**Egg loss % (#1297)** — the period's eggs that never became stock — cracked,
dirty and discarded, minus the cracked and dirty eggs that resolved to a grade
— over total eggs collected, × 100. Same setting rule as **Sellable %**; the
two rates add up to 100, and a period with no eggs has no rate (a dash).

**Report query bounding + concurrency limit (#311)** — every report (production,
sales, expenses, profit) is bounded to a validated range (default the last 7
days, capped at 366 — see Production report above) and its aggregation runs in
SQL rather than loading the account's full history into memory, so cost tracks
the requested range and flock count, not the farm's lifetime of data. On top of
that, concurrently in-flight report requests are capped **per account** (a
small default, e.g. 4 at once): a request over the cap gets HTTP 429 with a
`Retry-After` header instead of queueing or running unbounded — a documented,
retryable "try again shortly," never a silent hang or a degraded shared
service. One account's usage never affects another's — each account has its
own bucket, mirroring the per-IP auth rate limiting (#143) above but keyed by
account instead of client address, since a report is behind auth.

**Profit, basic (#91)** — confirmed order revenue − recorded expenses for
the range, both operands shown. Deliberately no COGS or inventory
valuation; those belong to a later accounting slice. Admin-only, as are
the sales and expense summaries.

**Payment (#89)** — money in against a **confirmed** sales order (spec
§10.11): date, amount in minor units, method (cash / check / card / bank
transfer / mobile payment / other), optional reference and note. The
currency copies from the ORDER at creation. Partial payments are normal;
**overpaying the outstanding amount is refused** (checked under the order's
row lock, so racing payments can't overshoot). A wrong payment is **voided**
with a reason — never deleted — and the outstanding grows back. An order
with non-voided payments refuses to void ("void the payments first").
Recording and viewing payments is the Sales tier (Owner/Manager/Sales,
spec §5.1); voiding a payment is corrective (Owner/Manager only), like every
other undo. On phones the settlement rail is two lines per payment, and
tapping one opens its details, where a live payment carries **void** and a
voided one its reason.

**Outstanding balance (#89, #769)** — per order: confirmed total − non-voided
payments; per customer: the same summed across their confirmed orders
(server-side sums, never client-aggregated pages). Shown on the order's
payments panel, the Customers page (whose column renders for admins only), and
— since #769 — as an **Outstanding** column on the Orders list, with an
**Unpaid only** filter beside it. Seeing the money is the **Sales tier**
(Owner/Manager/Sales) everywhere, but the gate sits in two different places and
that difference is the whole design of #769. Three routes are gated at the
route: `/customers/balances`, `/sales/{id}/payments` and the record-payment
route each carry `.RequireAuthorization(AuthPolicies.SalesAccess)`. The **Orders
list is not one of them** — `GET /api/v1/sales` is `AuthPolicies.SalesFlow`,
which admits Workers deliberately, because workers build orders. Inside that
route the handler asks the *same* `SalesAccess` policy, and its answer decides
exactly two things: whether the row carries an outstanding figure, and whether
`unpaid=true` is honoured. So widening the money tier means moving that one
policy, which moves the three routes and the in-handler check together; it never
means widening the Orders list's own route gate. The Customers page's
admin gate is presentation only — a Sales user may call `/customers/balances` —
so #89's endpoint is not a stricter tier and #769 relaxed nothing. A Worker
reaches the Orders list and its response carries no outstanding figure at all,
and `unpaid=true` from a Worker is **refused**, never silently ignored. The
list figure is computed in the same paged query as the rows, as a correlated
sum over non-voided payments, and the unpaid filter is a server-side predicate
over the whole result set rather than the current page.
"Unpaid" means **outstanding > 0**, so a partly-paid order is unpaid; Draft,
Cancelled and Voided orders carry **no** figure (payments attach to confirmed
orders only, and a zero there would read as settled) and the filter never
returns them.

**Expense (#87)** — a money-out record (spec §16, basic cut): date, category,
description, amount in minor units, optional flock link, optional note. The
currency snapshots from the account at creation and is never editable — a
later currency change must not re-denominate recorded spending. Corrections
edit in place under the Version token (mismatch → 409, the F16 water
pattern); there is no delete. Expenses are **admin-only end to end**, reads
included — the money/production split.
On phones, **Add expense** opens the form and category management. The
period total stays on the page; the period and category filters are compact
controls. Tapping a two-line row opens its details and audit actions.

**Expense category (#87)** — per-farm buckets ("Feed", "Vet"), name unique
per farm case-insensitively (precheck + `lower(Name)` index, the grade
pattern). Deactivating hides a category from new expenses; recorded ones
keep it (grandfathering). List/sum endpoints report a server-side period
total — clients never sum pages.

**Expenses period filter, and what "clear" means there (#667, #679)** — the
Expenses list filters on a from/to range that **defaults to the current farm
month**, unlike its sibling list screens which open blank, because this screen
shows a period *total*: opening blank would silently change the default view
from "this month's spend" to "every expense ever recorded, and a total to
match". So **Clear filters** here means *restore that default*, not *blank the
range* — the two readings are different intents and the control can only carry
one. The wider view is still reachable, as its own labelled **Show all time**
action offered from the empty state, where clearing to the default would change
nothing on screen.

## Cross-cutting

**Account** — the tenant, presented to users as a farm. Multiple accounts can
coexist; the farm code selects the tenant at sign-in, and the same email address
can belong to users in several farms. Every tenant-owned row carries
`AccountId`; the API enforces isolation with EF global query filters.

**Farm code (account slug, #531)** — the per-farm login identifier: a short,
stable, URL-safe slug (`Account.Slug`) for an account — lowercase letters,
digits and hyphens, 3–32 characters, no leading or trailing hyphen. Unlike the
account's internal id (a GUID), it is meant to be typed and read aloud. It is
chosen deliberately and changed only by the `rename-account` operator verb
(#732) — there is no endpoint and no Settings field, so a farm cannot rename
itself — and a handful of words are reserved (`api`, `admin`, `www`, `health`,
`app`, `login`, `auth`, and similar). A code a farm has moved off is
immediately reusable; there is no retired-code list. The default farm's code is
`default-farm`. Operators discover the codes with the `list-accounts` command.
The farm code is the way to disambiguate login across farms (#532): the sign-in
form requires it before the email, because one email address can now exist in
several farms and only the farm code says which one is meant, and a wrong or
unrecognised one is refused with its own message. Signing in with a
**passkey** (#320), where the operator has turned passkeys on for this web
address, is the one exception: the passkey names its farm.

On the SPA sign-in page the field is prefilled in two ways. A `?farm=<slug>`
link prefills the field with a validated slug (an invalid value is ignored, not
truncated, and no error is shown). And the page remembers farm codes that were
used to sign in successfully on this device and offers them as a picker: a
single remembered code prefills the field, and every remembered code — one or
several — renders a picker entry. Each entry is individually **revocable**
(#587): its Forget control, behind a destructive confirmation, removes that one
code from the device-local roster without clearing language, theme, or any
other per-device preference, and without touching any other farm's session.
Accepted disclosure: on a shared device the cached list is a durable roster of
which farms that browser profile uses — now revocable entry by entry, tracked
in #587, with the ADR revision owned by #537.

**Login email (#357)** — the address used with a farm code to sign in. An Owner
can replace it immediately from the Users screen; the new address becomes the
next login, the old address stops working, the user's open sessions end, and no
confirmation email is sent. Changing an Owner's own address is allowed only
while another active Owner remains on the farm.

**Farm provisioning (#533)** — the offline `provision-account` operator command
creates a new account, its ten canonical egg grades, its six packed-unit
conversions, and its first Owner as one transaction. The Owner receives a
generated one-time password and must replace it at first sign-in. A new farm
starts in UTC; after that password change, the Owner selects the farm's IANA
timezone in Settings. The command does not migrate the schema and is intended
to run with the ordinary DML-only runtime database role after the migration
job. A farm code is chosen deliberately, so the command echoes its normalized
value before writing and the database's unique index is the final authority
when two operators race for the same code. Correcting one afterwards is the
`rename-account` verb's job (#732), not a re-provision.

**Account status — active / suspended (#531/#532/#534)** — an account is
*active* by default. **Suspending** it takes the farm offline; **reactivating**
brings it back. Suspension is **immediate**: a suspended farm's users are
refused at sign-in *and* on their very next authenticated request, not merely
when their token expires, and every refresh session is revoked. Signing out
still works. Nothing is deleted, so reactivation restores the farm exactly —
except that sessions issued before the suspension stay dead, so everyone signs
in again. Operators run `suspend-account --slug <farm-code> [--reason <text>]`
and `reactivate-account --slug <farm-code> [--reason <text>]` at a shell on the
deployment. Each writes an audit row **when it actually changes the farm's
state**, so re-running either is safe and leaves one row per real transition.

**Farm / House** — physical hierarchy. Present as ids from day one, but real
Farm/House management arrives with later phases; each account runs on one
seeded farm and house. The farm's *settings* are already real (see below) —
they live on the **account** row, which is why an account is presented to users
as "a farm".

Plainly: **`FarmId` and `HouseId` are per-account stand-ins for a sub-entity that does not exist yet, and they are
NOT the tenant.** The tenant is `AccountId`. Multi-farm tenancy (#530) added
*accounts*, not Farm/House management. Every unique index **that is scoped to a
farm** is already `(AccountId, FarmId, …)`-prefixed, so the stand-ins stay
correct as they are. Not every unique index is — the account slug is globally
unique by design, and several others are keyed by their own parent rather than
by farm.

**Farm settings (#123, spec §4.5)** — the farm's own name plus the four things
that decide how it reads: **timezone**, **locale**, **currency**, and **unit
system**, with optional **first day of week** and date/time format overrides.
Only an Owner can open or edit them. Every authenticated role reads the
formatting and branding values through the account response because formatting
money, dates, and numbers is not a permission. They live on one screen —
**Setup → Farm settings** — which is also where the logo is uploaded and
cleared.

What each one *does today* is not yet what it will do. The **timezone** is fully
wired: it decides the operational day, and every capture screen's date field
follows it the moment it is saved. **Locale**, **unit system** and the
date/time **format overrides** are stored and validated, and nothing renders
through them yet — money still prints as `12.34 USD` and dates as ISO. They are
recorded now so the display work (#45, the i18n infrastructure) has settings to
read rather than a migration to run; the settings screen says as much rather
than promising an effect the app does not yet have.

Each one has teeth. The **timezone** is the farm's **operational day** — change
it and every date rule moves with it the same minute, so a timezone that the
system cannot resolve is refused outright rather than stored (the clock refuses
to guess a date, so an unusable zone must never reach the column). The
**locale** must name a real region — `en-US`, not `en` — because a region is
what carries number and date conventions. Saving uses the same **version
(concurrency token)** as everything else: whoever saves second against a stale
copy gets a 409 and reloads.

**Farm logo (#123)** — an image shown as branding in the app chrome, falling
back to Cluckwork's own branding when none is set. Only an Owner can upload or
clear it; everyone sees it. **PNG, JPEG or WebP, up to a configurable cap (2 MB by default) and 4096
pixels a side, and it must be a still image.** SVG is refused: it is a document that
can carry script, and this image is rendered back to every user of the farm.
Animated PNG and animated WebP are refused too — an animated frame can hide
data inside itself where the check that cleans the rest of the file never
looks.

The chrome renders it in a short row — a fixed height (~24px, about a line of
text) with the width following the image's own aspect ratio, bounded so a very
wide image cannot crowd the farm name out of the sidebar. So a simple mark and a
**wide wordmark** both read correctly; a wordmark uses the horizontal space
instead of being squashed into a square. What still does not survive that size
is a detailed illustration or a busy scene, which shrinks to something
unreadable — that belongs on the **farm banner**, below, a separate image
entirely.

**Farm banner (#179)** — a second, independent image: a wide/hero picture shown
full-size on a **post-login splash**, once per login, rather than in the short
sidebar row the logo occupies. A farm can have a logo, a banner, both,
or neither — setting or clearing one never touches the other. Same upload rules
as the logo (PNG/JPEG/WebP, a still image, no SVG, dimensions and metadata
handled the same way — see below), but its own larger size cap (5 MB by default,
since a detailed hero image is typically heavier than a small sidebar mark) and its own
Owner-only upload and everyone-sees-it read, same as the logo. The
splash is skipped entirely when no banner is set — it is never shown empty.

The pre-login screen itself has no farm to fetch a banner for — `/account/banner`
stays authenticated, and signing in is exactly what has not happened yet — but it
can still show one (#833): the device caches the banner's bytes locally the moment
the post-login splash fetches them. Not the same mechanism the cached **farm
palette** (below) uses: a colour is a few bytes of text and fits localStorage, but
production's Content-Security-Policy allows images only from this origin or a
`blob:` URL, never a `data:` one — so the banner's actual bytes live in IndexedDB
and are shown through a `blob:` object URL, the same mechanism the authenticated
logo/banner fetch already uses once signed in.

On a later visit, Login shows the cached image only when the farm-code field's
CURRENT value — typed, prefilled from a link, or picked from the remembered-farm
list — names the farm that cache entry belongs to; typing or picking a different
code hides it immediately, without waiting for the form to be submitted. A field
naming no cached farm at all (nothing typed yet, or a farm never signed in on
this device) shows plain Cluckwork branding instead. Forgetting a remembered farm
clears its cached banner alongside its cached palette.

Each cache entry also remembers WHICH account wrote it, not just the farm code:
a **farm code** can be reassigned to a different farm after a rename (#732 — see
above), so the code alone cannot tell "still the same farm" from "a different
farm now using this farm's old code". The moment a sign-in proves which account a
code belongs to today, a mismatched cache entry is cleared. Until that sign-in
happens, a device that already held one farm's banner may show it briefly under a
code since reassigned to a different farm — a stale attribution to a device that
already had those bytes, not a new disclosure to a device that never held them.

Deliberately narrower than the palette's own pre-login reach: the palette also
shows for a farm a `?farm=<code>` link merely *names*, even on a device that has
never signed in there, because a colour carries no private information. A banner
is farm-supplied imagery, so showing one to whoever holds a link — rather than
only to a device this farm has actually authenticated on before — would be a
new disclosure the owner did not approve; #833's own design note is explicit that
the banner's placement was approved, not a change to authentication or image
access. A `?farm=<code>` link therefore shows no banner, cached or otherwise,
regardless of what the device remembers.

What gets stored is never quite the file that was uploaded. The image is taken
apart and rebuilt, which drops two things on purpose: **embedded metadata** — a
photo taken on a phone carries the coordinates of where it was taken, which for
a farm is its address — and **anything appended after the image ends**, which is
the usual way something that is not an image hides inside one. The format is
decided by reading the file, not by trusting its name or what the browser called
it. A picture far larger than it looks is refused too: dimensions come from the
image's own header, so a small file claiming to be 30000 pixels across is turned
away before it can lock up the browser of everyone who loads the page.

**Farm palette** — The accent colour used across the app for everyone on a
farm, chosen by an Owner in Farm settings from a curated set (Aubergine,
Forest, Slate, Terracotta). It is farm-wide and applies to every role. Distinct
from **night mode**, which each person sets for themselves on each device: the
two are independent, and choosing a farm palette never changes anyone's
light/night preference. The set is curated rather than free-form because every
palette ships a contrast-checked light and dark pair; an arbitrary colour
cannot be held to that bar.

Selecting a palette previews it across the Owner's app without saving it.
Save settings commits it for everyone. Leaving Farm settings or a failed save
restores the saved palette; the preview is never cached on the device.

The palette is remembered per farm on each device (#586), so a farm's own colour can appear on the
sign-in screen before anyone signs in — when the sign-in link names that farm (`?farm=<code>`), or when
the device remembers exactly one farm. A device that remembers several farms shows the default until
sign-in, because at that point the app does not yet know which farm it is signing in to. Forgetting a
farm removes its remembered colour along with its code.

**Farm locale** — the farm-wide setting (part of **farm settings**, spec §4.5)
controlling how numbers, dates, and currency are formatted and displayed. Must
name a real region code (e.g. `en-US`, not `en`) because regions carry number
and date conventions. Independent of **UI language**: a user reading the
interface in English can still see figures formatted for their farm's chosen
locale.

**Currency change rule (spec §4.6)** — the farm currency can only be changed
while the farm has **written down no amount at all** in the current one: no
sales orders, no payments, no expenses, no priced product, and no feed money
(a purchase, a stock lot, or an item's default cost). Every one of those keeps
the currency it was recorded in and keeps it forever, so changing the farm
currency afterwards would leave the books reading in two denominations at once
— and a catalog price is worse than stale, because an order line that takes it
re-labels the raw number with the *order's* currency: $12.34 sold as ¥1,234.
The spec names the first three; the rest follow the same rule for the same
reason. The settings screen
shows the field locked with the reason before it is tried; the API refuses it
either way, and refuses the whole save, not just that field. A farm that truly
changes operating currency gets a new farm record — history is never
re-denominated. When the change *is* allowed, the currency's **symbol** and
**minor unit** are re-derived from the standard: `JPY` has no decimals, `KWD`
has three, an unrecognized code falls back to showing the code itself and two
decimals.

**Idempotency key** — every write request carries an `Idempotency-Key`
header. Retrying the same key replays the original response instead of
repeating the write — the safety net for flaky barn connectivity and the
backbone of the future offline mode (#50).

**Auth rate limiting (#143)** — the anonymous auth endpoints are throttled per
client IP to blunt password spraying and token replay: **login** strictly
(default 10 / 15 min), **refresh** more loosely (default 60 / 15 min — it also
carries legitimate automatic session traffic, so it must not share login's
budget). Over the limit returns HTTP 429 with a `Retry-After`; the SPA surfaces
it as "Too many sign-in attempts" and never tears down an already-signed-in
session. The real client IP comes from the reverse proxy's `X-Forwarded-For`
via the framework's forwarded-headers handling (trusted-proxy networks are
configured; a direct caller can't spoof the header). Limits and trusted proxies
are configuration. **The budget is combined across replicas only while Redis is
available.** The per-IP counter is the shared Redis-backed
`IFixedWindowCounter` (#544); when Redis throws,
`ResilientFixedWindowCounter` alarms and falls back to a process-local
`InProcessFixedWindowCounter`, and a blank `SharedState:Redis:ConnectionString`
registers only that process-local counter in the first place. In both of those
states each replica keeps its own count, so N replicas allow roughly N times the
intended budget. That is bounded rather than fail-open, and the dummy-PBKDF2
cost still applies, but it is not one budget.

**Account lockout (#128)** — a complement to the per-IP rate limit, working per
**account**: repeated failed logins (default 5) lock that one account for a
cool-off window (15 min), after which even the correct password is refused. The
reply is the SAME generic "Invalid email or password" (and PBKDF2 is still paid)
as a wrong password or an unknown email, so neither account existence nor
lockout state is revealed by the response. A successful login clears the
counter, and each failure is counted even under parallel attempts. Where rate
limiting blunts a spray across many accounts from one address, lockout blunts a
focused guess at one account from many addresses.

**Session tokens (#145)** — the short-lived **access token** (15 min) lives only
in the SPA's JavaScript memory and is sent as an `Authorization: Bearer` header;
it is never written to `localStorage`/`sessionStorage`, so an XSS payload has no
durable credential to steal and the 15-minute lifetime bounds any exposure. The
durable **refresh token** is an `HttpOnly; Secure; SameSite=Strict` cookie
path-scoped to `/api/v1/auth` — the browser attaches it automatically and JS
cannot read it. Its name includes the farm account ID (#532), so one browser can
hold independent sessions for several farms without one farm's login, refresh,
password change, or logout overwriting another's cookie. The SPA keeps the
non-secret farm ID in per-tab `sessionStorage`, while the access token remains
memory-only, so a reload names and silently restores that tab's farm even when
the browser holds several farm cookies. A fresh tab with several cookies and no
remembered farm still makes the server refuse to guess
(`Auth.FarmSelectionRequired`) and sends the user to login to choose a farm; it
rotates or clears none of them. Explicit logout removes the tab binding, and
closing the tab discards it with the rest of `sessionStorage`. An expired/absent
cookie lands cleanly on login.
CSRF is covered by SameSite=Strict plus a custom header (`X-Cluckwork-Auth`) that
a cross-site request cannot set. Rotation + theft-detection (single-use, revoke
the whole family on replay) are unchanged — this moved the storage, not the
hygiene. Tabs on the same farm still share that farm's cookie, so
two same-farm tabs refreshing at once would each present the same value and the
second could trip theft-detection, logging both out; refresh is therefore
**serialised across tabs** via the browser Web Locks API (#169) so only one tab
refreshes at a time and the next presents the freshly-rotated cookie. Server
theft-detection stays strict; browsers without the API fall back to per-tab
coordination only. As the server-side safety net for the case a lock can't cover
(a tab dying between sending a refresh and receiving the rotated cookie),
reuse-detection carries a short **idempotency grace** (#176): a token rotated in
the last few seconds whose replacement is still the live tip is treated as a
benign retry — the caller gets a fresh token instead of the family being revoked.
The grace is deliberately tiny (default 10s) vs the ~15-min refresh cadence, and
**bounded to a single hop** (the link revoked by a grace-advance can't itself be
graced), so a stolen token can't be leap-frogged down the chain and a genuinely
replayed/stale token is still caught and revokes the whole family. Consuming a
token is an atomic compare-and-swap (a per-token concurrency stamp), so concurrent
replays can never fork one token into two live sessions.

**Superseded-flight cookie revocation (#393)** — a refresh (or sign-in, or
password change) that goes stale mid-flight — superseded by a newer sign-in
before its own response lands — still rotates its farm's refresh cookie the
instant the browser receives that response, before the app's own bookkeeping
ever runs. The stale flight's cookie is therefore always revoked. Which of two
responses for the **same farm** the browser kept is real network timing, so a
same-farm account switch during an in-flight refresh can still surface as an
unexpected "please sign in again." A different farm's cookie is a different
name and cannot be touched by that race (#532). No work is lost; see the Help
page's "Signing in" section.

**Credential epoch (#364)** — a monotonically increasing per-user number carried
in every access token and stamped onto every refresh token. A request is valid
only when its epoch matches the current user record, so an administrative
credential reset can invalidate access tokens immediately without a per-request
revocation list. The epoch readers ship before the mutations that advance it;
deploys must drain older replicas before enabling those mutations.

**Disabled user (#356)** — an Owner-only Users-screen action that revokes a
colleague's access without deleting them. A disabled user cannot sign in,
cannot refresh an existing session, and cannot obtain or spend a **step-up
grant**; every one of their live sessions stops working on its very next
request, not once the access token's ~15-minute lifetime happens to run out —
the disable bumps the target's **credential epoch** (see above), rotates
their security stamp, and revokes every refresh token, mirroring the side
effects a role change applies. Re-enabling is reversible but deliberately
**not symmetric on the credential epoch**: it also rotates the security
stamp (so a stale concurrent password-reset write cannot silently restore
the disabled flag), but it does NOT roll the credential epoch back, so every
credential issued before the disable stays permanently dead and the user
signs back in fresh; nothing minted before the disable is ever revived. The
account's last active Owner cannot be disabled
(refused inside the same account-locked transaction that guards a demotion),
and nobody can disable themselves (refused at the endpoint before validation
even runs). This is not deletion: a disabled user's row, their audit trail,
and every record elsewhere that names them (created-by trails, refresh-token
history, orders they raised) are untouched; hard delete of a user account is
out of scope here (personal-data erasure is #272). Break-glass recovery
**refuses** a disabled target rather than resetting its password — a reset
would not restore access, because a disabled user is turned away before the
password is ever checked; re-enable them first.

**Two-factor authentication (#1277)** — signing in with the password and a
second proof from a phone: an **authenticator code**, or a **recovery code**
without the phone. Any user turns it on from **Account** → **Security** →
**Set up**, after confirming it's them with their password (see **Step-up
authentication**). The set-up screen shows a QR code, the set-up key as text
and, on a phone, a link that opens the authenticator app. It warns that the
user's other devices and connected apps will need to sign in again, and
confirming a code from the app turns it on, ends every other session and
connected app, keeps this device signed in, and shows the ten recovery codes
once. A wrong code shows the tries left, except one that is not six digits,
which is refused without a count; the fifth wrong code, or a set-up older
than 10 minutes, ends the set-up and the user starts again. **Replace
authenticator app** (for a new phone) runs the same set-up after a step-up with
the password and a code; the old app keeps working until the new one's code is
confirmed. Turning it on and replacing the app are audited
(`User.TwoFactorEnabled`).
Every **Owner** must set up a **passkey** or two-factor authentication (#1281,
#1443). From the Owner's first request the Owner has `TwoFactor:OwnerGraceDays`
days, 14 by default. Until that deadline, the **Dashboard** and the **Account**
screen show "Every Owner must set up a passkey or two-factor authentication. Set
it up by <date and time>" where passkeys can be used here, or "Every Owner must
use two-factor authentication. Set it up by <date and time>" where they cannot
(while passkeys are off, on an IP address, in an unsupported browser, or if the
check fails), in the browser's time zone, with **Set up**. When
passkeys are on at this web address, **Set up** goes to **Account** →
**Security** without opening a dialog so the Owner can choose **Add passkey** or
**Set up**; while passkeys are off, it opens the authenticator-app set-up
directly. No other screen shows the banner. From the deadline, the app shows
only the **Protect your account** set-up screen, which offers **Set up a
passkey** (when passkeys are on and this browser and address can use them),
**Set up two-factor authentication**, and **Sign out**, until either factor is
set up, and then opens the page the Owner asked for. Sign-in itself is never
refused. An operator can switch the requirement off for every Owner with
`TwoFactor:RequireForOwners`.

**Authenticator app (#1277)** — the phone app that shows a new 6-digit code
every 30 seconds for each account added to it. Cluckwork appears in it as
"Cluckwork (farm name)" with the user's email.

**Authenticator code (#1277)** — the 6-digit code from the **authenticator app**.
Not "verification code", and never shortened to "code" where the **farm code**
is also on screen. Each one works once.

**Recovery code (#1277)** — one of ten single-use codes, shown once when
two-factor authentication is turned on, for signing in or confirming it's you
without the phone. Each is 16 letters and digits, shown as
`XXXX-XXXX-XXXX-XXXX`, and is accepted with or without the hyphens. The **Security** section shows how many are left
and, from 2 or fewer, warns. **Regenerate** (password and a code) replaces the
whole set and shows the new one once; the old codes stop working. It is audited
(`User.RecoveryCodesRegenerated`). Using one is audited too
(`User.RecoveryCodeUsed`).

**Turn off two-factor authentication (#1277, #1443)** — a user removes their own
authenticator app from **Account** → **Security** → **Turn off**, after a
step-up proof (a passkey when they have one and passkeys can run here, or the
password and a code). Their authenticator app and recovery codes stop working,
every other session and connected app ends, this device stays signed in, and the
next sign-in asks for the password only unless they still have a **passkey**
(in which case their passkeys keep working). It is audited
(`User.TwoFactorDisabled`). Removing another user's is **Reset two-factor
authentication**. Anyone who has a **passkey** sees **Turn off** hidden at a
web address where passkeys cannot be used (with an explanation that the
authenticator app is the only usable second factor here, because a stored
passkey still counts and password-only sign-in stays refused), and **Turn off**
stays disabled while the passkey list is loading or failed. While the Owner
requirement is on (#1281, #1443), an Owner with no passkey cannot turn it off:
**Security** says why in place of **Turn off**; an Owner who has a **passkey**
can turn the authenticator app off where passkeys can be used here.

**Reset two-factor authentication (#1280, #1443)** — an Owner, or `recover-admin`,
removes another user's authenticator app and recovery codes so they can enrol
again, for example after
they lose their phone or their recovery codes. On the Users screen the selected
user's inspector shows **Two-factor authentication** as On or Off, and for a
user with it on, other than yourself, offers **reset two-factor**. The
confirmation asks for a step-up proof (see **Step-up authentication**). The
reset deletes the user's authenticator key, recovery codes and any started
enrolment, bumps their **credential epoch** and rotates their security stamp,
so every session, connected app, step-up grant and pending sign-in code step
they had is refused. Their next sign-in takes the password only, unless they
still have a **passkey** (removing passkeys is a separate action). It is audited
(`User.TwoFactorReset`). An Owner cannot reset their own two-factor
authentication; they replace their authenticator through enrolment.
`recover-admin` clears an Owner's second factor and passkeys together with its
password reset.

**Passkey (#320, #1443)** — a way to sign in without typing the password:
the user's phone or computer checks their fingerprint, face or PIN, then proves
it holds a key registered to that user. A passkey alone counts as both steps
of a sign-in. Like the **authenticator app**, it is a second factor: a user who
has either can no longer sign in, change their own password, or step up with
the password alone, and the second sign-in step accepts a passkey, or the app's
**authenticator code** or a **recovery code** when the user has the app. A
passkey alone is a step-up proof, and it meets the Owner requirement (#1281,
#1443). Users with a passkey or the app sign in fully again every
`Auth:EnrolledSessionMaxDays` days. A passkey is not what this glossary calls
**two-factor authentication**, which is the authenticator app, and removing a
user's passkeys is a separate action from **Reset two-factor authentication**.

Passkeys are off until the operator lists the app's web addresses in
`Passkeys:Origins`; until then no screen offers to add a passkey, sign in with
one, or confirm an action with one, and **Account** → **Security** lists any
passkeys a user already has with **Remove** only, the same at a web address
that is not on the list. Signing in with a
passkey needs no farm code: the passkey says which farm it belongs to. If a
farm code is already in the field, the passkey must belong to that farm. A
passkey works only at the web address where it was made, and **Account** →
**Security** shows that address when there is more than one. Any user,
whatever their role, may register up to five passkeys in all. A passkey saved in a
phone's or browser's password manager also works on that person's other
devices. (#1444) When passkeys are on at this web address, a user without a
passkey whose browser can create one sees a one-time suggestion in that browser
after a password sign-in (following any forced password change), with **Create
passkey** and **Not now**, unless they are an Owner who already sees the
Owner-requirement notice. Showing the suggestion ends it for that user in that
browser; anyone who skips it can still add a passkey in **Account** →
**Security**. Where passkeys are on, an Owner who has exactly one passkey and no authenticator app sees a suggestion in
**Account** → **Security** to add a second passkey or the authenticator app;
while passkeys are off at this web address, that suggestion is omitted (a
passkey-only user cannot confirm either action there) and the last-factor
explanation points to a web address where passkeys are on or to another Owner
removing their passkeys.

Registering a user's first passkey, when they have no authenticator app, ends
every other session and connected app and keeps this device signed in, as
setting up two-factor authentication does; later passkeys end nothing.
Removing one of their own passkeys does the same. While the Owner requirement
is on, an Owner cannot remove their last passkey if they have no authenticator
app: **Security** explains why in place of **Remove**, and the server refuses
with `Auth.LastFactor`. Another Owner can still remove an Owner's passkeys from
the **Users** screen (**remove passkeys**), which ends every session and
connected app of that user, as with a two-factor reset. Every user keeps
a password, which recovery still uses. A user with only passkeys has no
recovery codes, and the password alone cannot add a passkey or complete step-up
where passkeys cannot run (off at this web address, an IP address, or an
unsupported browser — the dialog warns why and disables the action button): if
every passkey is lost or passkeys are turned off, an Owner removes the user's
passkeys, after which the password works again; for an Owner, another Owner
does it, or the operator runs `recover-admin`. A password reset or change
leaves the passkeys in place; `recover-admin` clears both. Signing in with a
passkey never skips a pending forced password change.

**Version (concurrency token)** — every mutable aggregate carries a `Version`
that each mutation bumps. Two concurrent edits: first save wins, second gets
a 409 and retries against fresh state. Append-only aggregates (bird
movements) don't need one.

**Operational day** — dates are farm-local calendar dates, resolved from the
farm's own timezone rather than UTC (#35, #155). This is what "today" means for
every rule that turns on a date: whether an egg lot is still under **withdrawal
restriction** and which lots a sale may draw on; whether a daily entry, bird
movement, feed or water usage, purchase, stock correction, expense, sales order,
payment or flock placement is dated in the future; the day a flock's
**deplete** or **archive** is stamped with; and the default window and future
guard on **reports**. They all read one boundary, so a lot can never count as
sellable on one screen and restricted on another, and "in the future" cannot
mean different things on two screens of the same farm.

It matters most around midnight. At 18:00 on July 15 in Los Angeles it is
already July 16 in UTC, so on a UTC boundary a lot restricted through the 15th —
eggs still inside a medication withholding period — would read as available a
day early. A farm ahead of UTC has the mirror problem: its legitimate today
looks like tomorrow. Recording a genuinely future day is refused outright, with
no day-either-side slack.

The date fields agree with it (#123). Every picker that records *when something
happened* — daily entry, flock placement and bird movements, water, feed
purchase and usage, expenses, sales orders and payments, and the `to` end of a
report range — opens on the farm's today and refuses to go past it, the farm's
and not the one on the device in your hand. So a phone travelling ahead of the
farm never offers a day the save would then refuse, and a phone behind it never
hides a legal one.

Three date fields are deliberately *not* capped, because a future date is the
point of them: a feed lot's **expiry**, and the range filters on History and
Water. Change the farm's timezone and every capped picker follows on the next
screen that renders.

**Roles (#103, spec §5.1)** — five shipped: **Admin (owner)** does
everything, including farm settings, branding, and user management;
**Manager** runs farm operations, including corrections, operational catalogs,
money reports, and **creating flocks**; **Worker** (a user with no role) records the day's
work — daily entries, feed, water — for assigned/unrestricted flocks
(spec §5.3 — no assignments = account-wide, the first assignment
restricts), but **cannot create a flock** (#388: a scoped Worker cannot
assign the flock it just created, so flock creation is Owner/Manager
administration); **Sales** handles customers, orders, and payments but
no production capture; **Read-only** sees stock, history, and reports only.
Vet/Consultant is deferred until a health module exists to gate, and
house-level scoping until houses are real entities. The SPA hides gated
controls; the API returns 403 with a problem body regardless. The role travels as a `role` claim in the
access token and is re-read at every token refresh.

### Flock scoping

A Worker's reads are limited to their assigned flocks plus farm-wide rows
(rows with no flock, e.g. farm-wide expenses). Only a plain Worker is ever
scoped this way (#612): Owner, Manager, Sales, Read-only, and an unknown/Denied
role all ignore retained assignment rows and stay unrestricted, even a
promoted user who kept assignment rows from when they were a Worker — those
rows go inert on promotion and reactivate on demotion back to Worker, with no
separate flag and no assignment-write serialization. A Worker with no
assignment rows, or with a farm-wide (no-flock) assignment row, is
unrestricted too. An unassigned flock's detail returns 404 — symmetric with
the list, which simply does not show it (not 403). Writes were already scoped
by the flock-assignment guard; this extends the same boundary to reads. Flock
**creation** sits outside scoping entirely (#388): no Worker may create a
flock, restricted or not — there is nothing yet to assign it to, and doing so
is Owner/Manager administration (`AuthPolicies.AdminOnly`), the same gate as
editing or depleting one.

**Users screen** — Owner-only user management (#103): create a user with
email, password, an optional **display name**, and one of the five roles, and
manage worker flock assignments (spec §5.3) — assigning a **new** flock is
refused (`Users.FlockAssignmentsWorkerOnly`) unless the target is currently a
plain Worker; a promoted user's already-retained rows stay visible and can
still be removed (#612). A user's name can be set at
creation and later changed from the row's **edit** action (#163; blank clears
it back to "—"). The row's **password** action sets a new password without
knowing the current one (#165) — the forgot-password path, since there is no
email reset. The row's **role** action changes an existing user's role —
promote or demote among the five roles (#355). It **refuses self-targeting**
(ask another Owner) and refuses demoting the account's **last Owner** (a farm
cannot lock itself out of user administration). Every role change requires a
**step-up grant** (see below), whether it promotes, demotes, or apparently
resubmits the current role. Any actual change is audited (`User.RoleChanged`,
old to new) and, like a password reset,
bumps the target's **credential epoch** and revokes their sessions — a demoted
user's already-issued access token stops working on its very next request, not
merely once its ~15-minute lifetime runs out.

**Password change (#165, #1443)** — two paths with different rules. An Owner sets any
*other* user's password from the Users screen without the current one; any
signed-in user changes their OWN from the **Account** screen by entering their
current password and the new password, plus a second proof if they have one:
with a **passkey** (when passkeys can run at this address), **Change password**
opens the browser's passkey prompt after client-side validation of the new
password, and a user who also has an authenticator app can switch with **Use an
authenticator code** (and back with **Use a passkey**); with the authenticator
app alone, the form asks for an authenticator or recovery code; a passkey-only
user where passkeys cannot run sees a warning and **Change password** stays
disabled. The Owner path **refuses self-targeting**: skipping the
current-password proof for your own account would turn a stolen access token
into a permanent takeover, so an Owner changes their own password like everyone
else. One Owner *can* reset a co-Owner's password (all Owners are equivalent);
every administrative reset requires a **step-up grant** (see below), regardless
of the target's role. It is audited (`User.PasswordSet`).
Both revoke every refresh token for that user, so other devices are signed out
— the self-service path hands the device that made the change a fresh pair so it
stays signed in. Since #364, both paths also bump the user's **credential
epoch** (see above) in that same transaction, and every authenticated request
is checked against it — so an already-issued access token is rejected on its
very next request, not merely bounded by the ~15-min access-token lifetime.

**Step-up authentication (#308, #360, #606, #1277, #1443)** — a fresh proof of identity
required on top of a valid access token. An Owner gives it before these
Users-screen actions: **creating any user**, **resetting any user's password**,
**changing any user's role** (#355), **changing a login email**, **disabling a
user**, **re-enabling a user** (#356), **assigning a worker to a flock**,
**removing a worker's flock assignment** (#606), **resetting a user's
two-factor authentication** (#1280), or **removing a user's passkeys**. The first three are
unconditional: roles grant different, non-ordered capabilities, and every new
or replaced authenticator can outlive a stolen-but-still-valid Owner access
token (good for ~15 min — merely holding it bumps no credential epoch, see
**Credential epoch** above). Disable/enable and login-email changes likewise
alter durable access, and a two-factor reset or passkey removal ends another
user's second factor and every one of their sign-ins (#1280). Flock scope can narrow or widen a
Worker's durable authorization — including restoring farm-wide Worker scope when the last
assignment is removed — which is exactly the durable-access shape the other
categories are already gated for, so #606 closed it rather than leaving
it as a declared-safe exception. Editing a display name remains **ungated**.
The proof is collected inline in each gated action's dialog (never a separate
popup), which the SPA exchanges for a short-lived (5 minutes by default),
single-use, account-and-user-bound **step-up grant** via `POST /auth/step-up`
and attaches to the one follow-up request. The grant is a
JWT carrying a DIFFERENT audience than the normal access token, so it cannot
be used as a Bearer token anywhere else; it is invalidated by a security-stamp
change (any password change/reset for that user) and by that user logging out,
and a used or expired grant is refused. Every rejection reason (missing,
expired, replayed, wrong actor, wrong account, stamp-revoked, or
logout-revoked) returns the identical non-enumerating denial, so a caller
cannot tell which one applies. An entered password or code is never stored —
held only in the dialog's own field and cleared the instant it is sent.
Trusted offline provisioning, seeding, and `recover-admin` commands use their
separate one-shot trust boundary and never select a browser-visible bypass.
What proof the dialog asks for follows what the signed-in user has:
a user with a **passkey** (when passkeys can run at this web address and browser)
sees "Use your passkey to confirm this action." and confirms with their passkey
in one step using the action's normal button; if they also have two-factor
authentication on, they can switch with **Use password and authenticator code**
(and back with **Use a passkey**). Where passkeys cannot run (off at this web
address, an IP address, or an unsupported browser), a user who also has the
authenticator app sees only the password and code fields, while a passkey-only
user sees a warning explaining why and the action button stays disabled.
For a user with two-factor authentication on and no passkey (#1279), step-up
takes the password **and** an authenticator code or a recovery code, entered in
a second field beside the password and cleared with it. The password alone is
refused for anyone who has either factor, and that refusal counts no failed
attempt. Each code works for one action only, so a second gated action straight
after waits for the authenticator app's next code.
A user with neither factor steps up with the password alone.
Any user steps up on the **Account** screen's **Security** section too (#1277,
#1443): **Set up**, **Replace authenticator app**, **Regenerate**, **Turn off**,
**Add passkey**, and **Remove** on a passkey each use the same step-up proof
rules.

**Connecting an app (#798, #1443)** — approving an outside app, such as an AI assistant,
to act as you through OAuth. The app sends you to Cluckwork's consent screen
(`/connect`), signing in first if needed; the sign-in screen names the app it
continues to. The screen shows the app's self-chosen name with its **Verified
domain** or an **Unverified app** marker (see **Verified domain**), what it asks for (**Read farm data**, **Record daily entries**, **Submit daily entries**, **Record farm operations**, **Record expenses**),
that it acts as you with only your access, and where the browser returns. Each
requested permission has a checkbox (#1326): the person unticks what they don't
want, **Read farm data** included, and confirms with **Allow** and a **step-up
grant** (see above) — a **passkey** alone when they have one and passkeys can
run here (with "Use your passkey to confirm this action." above **Allow**, and
**Use password and authenticator code** if they also have the authenticator app),
**Your current password** and a code when two-factor authentication is on, or
**Your current password** alone when they have neither factor — or chooses
**Cancel**. For a passkey-only user where passkeys cannot run, the screen shows
a warning and disables **Allow**. Unticking
everything leaves only **Cancel**. The app gets only the ticked permissions. Every
approval spends a step-up grant, a reconnect included, and the checkboxes show on
every connection, even for an app already approved for everything. When an app
connects again, what an earlier approval allowed starts ticked and marked **Already
allowed**; each other permission starts unticked and is marked **New**, meaning it is
in no current approval. Declined permissions are not remembered. That is how a
connection gains a permission added later: the app reconnects and the person ticks
it. A permission the person's role cannot use is marked **Not allowed for your
role**, has no checkbox and is never granted; the server decides this from the
tools' own role rules. Unticking a permission does not remove it from an earlier
connection: those keep their access until **Disconnect**.
**Details** holds the longer explanations and **Not you? Sign out**. The app's
access never expires on its own; see **Disconnecting an app**, which also covers how approvals are audited.

**Verified domain (#1148)** — the website an app's details came from, shown on
the consent screen and the sign-in screen that leads to it. An app can identify
itself with the https address of a small document it publishes (a client ID
metadata document); Cluckwork fetches that document itself, so the app's return
addresses really come from whoever controls that address. **Details** names the full
address, because some websites let anyone publish a file. Only the address is
checked: the app's name is still its own choice. An app that registered itself instead is
marked **Unverified app**. A verified app that returns to an address on this
computer is still taken on trust about which program receives the approval.
Connecting, disconnecting, auditing and the farm switch work the same either way.

**Disconnecting an app (#799)** — ending a connected app's access. **Account** ›
**Connected apps** lists the apps you allowed, each with what it **Can** do (the
consent screen's words), when it was **Connected**, and when it was **Last used**,
which the server records at most once every 15 minutes per approval, and only
for a request that passed the account and credential checks (#1229). An app
unused for 30 days is marked, and the panel suggests disconnecting it. The Owner's
**Setup** › **Connected apps** page lists every app on the farm, with a **Person**
filter. **Disconnect**, after a confirmation, revokes every approval the person
gave that app and every token from them, so the app is refused on its next
request; the person keeps their sign-in and can connect it again with their
password. An Owner can disconnect anyone's app on their own farm, which does less
than disabling the person. Each disconnect writes an **App disconnected** audit
event naming the person who did it. **Can** covers every approval the person gave
the app, so connecting it again with fewer permissions does not narrow it; to take a
permission away, disconnect the app and connect it again. Approving an app writes
**App connected** (an approval for a set of permissions not approved before, wider or
narrower) or **App reconnected** (an approval of exactly the permissions of an earlier
one); each names the person, the app, what was allowed and what the app asked for.

**Allow connected apps (#1146)** — the Owner's farm-wide switch at the top of
**Setup** › **Connected apps**, on by default. Off, the consent screen refuses
every app without asking for a password, and every app's token is refused on its
next request with **Connected apps are off**; registering an app is unaffected. It
revokes nothing: turning it back on restores every connection nobody
disconnected. It saves on its own, under the farm's settings version, so a Farm
settings save or a second Owner holding an older version gets a conflict instead
of overwriting it. Each change writes a **Farm settings updated** audit event with
the switch on both sides.

**First-run admin provisioning (#283)** — how a fresh deploy gets its first
Owner without ever shipping a repo-known credential. The default account, the
four assignable roles, and the default egg grades are **static reference
data**: they ship inside the EF migrations themselves (no runtime seeder, no
`Seed:*` config — a migrated database already has them). The first admin does
**not**: an operator runs the offline `bootstrap-admin --email <address>`
command once, which generates a random password, creates the Owner with it,
and writes the password to **stdout only** — never the application logger or
the OTLP pipeline — and prints the **farm code** alongside it, which #532 made
a required sign-in input. A host's stdout collector (docker logs, journald, a
platform log pipeline) may still capture it, so that output must be treated
as sensitive while the password is valid. Re-running the command against an
already-provisioned account is a safe no-op (no second Owner, no password
reprinted).

A migrated-but-unprovisioned **default account** has **no administrator to sign
in as**, so the **login screen says so**: a sign-in attempt while the default
account has no Owner answers with a short notice that no **administrator**
account exists yet, pointing at whoever administers the server, instead of the
usual "invalid email or password", which would describe a typing problem the
operator does not have. It disappears for good once the default account has an
Owner.

The notice publishes **no command and no deployment detail**: a page reachable
by anyone is the wrong place to describe how the server is run, and the setup
steps belong in the README. It is reported on the **failed sign-in itself**, not
by a status check the page polls, so only someone actually attempting to sign in
is told anything. It does not **enumerate**: the condition is a property of the
**default account** and never of the address that was typed, so no attempt
reveals anything about any particular account, and once that account has an
Owner the response is byte-identical to the ordinary non-enumerating denial.

It does **disclose one fact**, that the default account has no Owner, and that
scope is exact in both directions. It can be true while ordinary non-Owner
accounts exist and are protected, because the predicate is the absence of an
*Owner* and the seeders create Workers and Managers without one; and it can be
true while an Owner exists under a *different* account, because the predicate is
scoped to the default account rather than to any Owner anywhere. Accepted
deliberately: the fact is not a credential and grants no access, on a genuinely
fresh install with no users at all it is already inferable by anyone who can
reach the form, and the alternative is leaving an operator stranded at a form no
credential of theirs can satisfy.

This is a **separate mechanism** from break-glass recovery below (a pre-auth,
one-shot setup secret vs. an offline recovery for a locked-out existing account)
and from the browser step-up re-confirmation a signed-in Owner uses for
sensitive actions (#308). Those are three distinct credential types, audiences
and lifetimes, never conflated.

**Must-change-password gate (#283)** — the flag (`ApplicationUser
.MustChangePassword`) that forces the printed one-time password to actually
get replaced instead of sitting valid indefinitely. Set by `bootstrap-admin`
and `provision-account` on the Owner each command creates. While set, the access
token carries
a matching claim, the SPA shows a **"Set your password"** screen in place of
the app (any route), and the API refuses every other endpoint with 403 except
signing out and the change-password call itself. Submitting the printed
password as the "current" one and a new password clears the flag — the same
`/auth/change-password` endpoint the Account screen's regular self-service
change already uses. Resetting a user's password through any other path (an
Owner's Users-screen reset, break-glass) also clears a pending flag, so a
locked-out first-run admin is never left stuck.

**Break-glass reset (#265)** — the recovery path for the one case that
**self-service password change** and **first-run admin provisioning** leave
uncovered: a **sole Owner** who has lost their password. There is no email
reset, self-service needs the current password, and an Owner cannot reset their
own account — so without this the only recourse is direct database surgery. An
operator with server access runs the offline `recover-admin` command, which
resets the password to a freshly generated temporary one, **clears any lockout**,
rotates the security stamp, and revokes every session, printing the temporary
password and the farm code to stdout. It is audited as
`User.BreakGlassReset` (distinct from `User.PasswordSet`, and recording the
reason + the host it ran from) so the reset is conspicuous in the audit log. The
temporary password must be changed on first login.

**UI language** — a per-user preference controlling the language the interface
renders in. Stored on `ApplicationUser.Language` as a BCP-47 primary language
subtag (e.g. `en`) in lowercase; `null` means follow the app's default. Three
packs ship today — English (`en`), Spanish/Español (`es`), and Tagalog (`tl`,
both machine-drafted, pending native-speaker review) — selectable per-user
from Account → Preferences. English is the fallback for any string a pack
hasn't translated yet: the string sweep (#182) is ongoing, so screens not yet
externalized to the catalog still render in English regardless of the chosen
language. Set via `PUT /api/v1/me/language`; read via `GET /api/v1/me`.
Only English ships with the app; a device downloads another pack the first
time it switches to it, then keeps it for offline use (#1149). Switching to a
pack the device has never loaded needs a connection; offline, the interface
stays in its current language and says so.
Independent of **farm locale**, which controls number/date/currency
formatting.

**Export (manual backup) (#95)** — admin-only downloads of the account's
data as CSV files: one file per dataset, or a **full account export** — a
single zip with every dataset plus a manifest of row counts. CSVs are
RFC 4180 (UTF-8 with BOM), dates ISO-8601, money as raw minor units with
currency columns — a copy of what's stored, never a re-formatting. Cells
that a spreadsheet would run as a formula are prefixed so they render as
text. Scheduled backups belong to Phase 1.5 (spec §17.5).

**Dialog (#131)** — the popup that adding and correcting happen in. A
**New …** button sits beside the screen's title, and each row's **edit** or
**correct** link opens the same form seeded with that row's values; a
drill-down panel's actions (record a purchase, feed usage, a stock
correction, a bird movement, a customer payment) work the same way. The list
never shifts to make room for a form, and closing — **Cancel**, Escape, or a
click outside — records nothing and discards what was typed: reopening starts
from a clean form, never a half-finished one (#314). What a dialog submits is exactly
what the old inline form submitted: same fields, same validation, same
idempotency and version guards. Screens whose whole job is capture keep their
form on the page: **Daily entry**, **Water**, recording an expense, and
adding lines to a draft order.

**Confirmation (#135)** — the dialog a one-way action asks through before it
runs. Submitting a day, confirming or cancelling an order, depleting or
archiving a flock: each states what is about to happen and waits. **Cancel**
is what the keyboard lands on, so a stray Enter never takes the action, and
Escape or a click outside means no. The ones that **undo or retire** something
— void, cancel a draft, deplete, archive — colour their button red, the only
red fill in the app. Submitting a day and confirming an order are just as
irreversible but are the ordinary path through the week, so they stay
aubergine: a red button on the most routine action would say nothing.

**Void reason (#135)** — voiding a daily entry, a payment, or a confirmed
order asks in the same dialog, plus a required **Reason**. The reason is
stored with the void and shown wherever the voided record appears, so it is
the record of why. An empty reason is refused in place and what has been
typed stays put.

**Install to home screen (#142)** — Cluckwork can be installed from the browser
onto a phone or tablet, where it gets its own icon and opens in its own window
with no browser chrome. It is the same app either way, not a separate download:
there is nothing to update from a store, and it still needs a connection to do
anything — installing does **not** make the app work offline. Offline capture is
a later, deliberate piece of work.

Installing is only offered on a **secure (https) connection**. On a plain-http
address the browser does not show the option; the app itself works exactly as it
does in any browser.

**New version is ready (#142)** — after a deploy, an installed app notices the
new version in the background and asks before switching, rather than reloading
underneath whatever is being typed. Accepting reloads onto the new version; the
prompt reappears next time if it is dismissed. Nothing is lost by leaving it —
the running app keeps working until the switch is accepted.
