import { useCallback, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Pencil, Plus, Users } from "lucide-react";
import {
  DialogActions, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField,
} from "@mui/material";
import {
  createCustomer, listCustomerBalances, listCustomers, updateCustomer,
} from "../api/cluckwork";
import type { Customer, CustomerBalances } from "../api/cluckwork";
import { useFormat } from "../farm/useFormat";
import { useAuth } from "../auth/useAuth";
import { BusyButton } from "../components/BusyButton";
import { Dialog } from "../components/Dialog";
import { EmptyState } from "../components/EmptyState";
import { DialogError } from "../components/DialogError";
import {
  LedgerTableContainer, ListInspectorPane, RecordInspector, STICKY_TABLE_HEAD_SX, selectableRowProps,
  useClampSelection,
} from "../components/FieldConsole";
import { usePagedList } from "../components/usePagedList";
import { useDialogAction } from "../components/useDialogAction";
import { useLatestLoad } from "../components/useLatestLoad";
import { newId } from "../lib/ids";
import i18n from "../i18n";

// MUI's auto table layout shrinks any wrappable cell below its content width,
// so short values (names, numbers, chips, actions) are pinned; free text wraps.
const NOWRAP = { whiteSpace: "nowrap" as const };

interface EditForm {
  id: string;
  version: number;
  name: string;
  phone: string;
  email: string;
  address: string;
  note: string;
}

// Matches the endpoint's DefaultPageSize (CustomerEndpoints.cs) so a full page
// is exactly what the server considers one.
const CUSTOMER_PAGE = 100;

// The scopes that own a dialog (#703).
const DIALOG_SCOPES = ["create", "edit-customer"] as const;

// #23: customer book — name + phone required, the rest optional.
export function CustomersPage() {
  const { t } = useTranslation("customers");
  const fmt = useFormat();
  const { t: tc } = useTranslation("common");

  // Balances are money data (#89): the column renders for admins only and the
  // API refuses workers regardless.
  const { isAdmin, role } = useAuth();
  // #512 US5 (T058, FR-045) — customer names link into URL-filtered Sales,
  // but only for a role that can actually SEE Sales (the same gate
  // Dashboard's recent-sales panel already uses) — a ReadOnly/Denied user
  // would just hit a 403, so their row stays plain text.
  const canSeeSales = role !== "ReadOnly" && role !== "Denied";
  // #511 — the customer book is server-paged and unbounded; rendering one page
  // with no pager silently hid every alphabetically later customer. The empty
  // dep array is load-bearing: this list has no filter, so `fetchPage` keeps
  // ONE identity for the life of the screen, and the hook's "a new fetchPage
  // identity IS a filter change" effect never re-fires.
  const fetchCustomers = useCallback(
    (offset: number, limit: number) => listCustomers({ limit, offset }),
    [],
  );
  const customerList = usePagedList<Customer>({
    fetchPage: fetchCustomers,
    pageSize: CUSTOMER_PAGE,
    errorText: () => i18n.t("customers:loadCustomersErrorMessage"),
  });
  const customers = customerList.rows;
  const [balances, setBalances] = useState<CustomerBalances | null>(null);
  // #908 — the bottom inspector's selection.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // #908 — clears the selection if the row it names ever leaves the loaded
  // page (this screen never removes a row today, but the same shape is
  // wired uniformly across all five setup lists).
  useClampSelection(customers?.map((c) => c.id) ?? [], selectedId, setSelectedId);
  const selectedCustomer = customers?.find((c) => c.id === selectedId) ?? null;
  // #703 — the flight guard (#236), the per-place message slots (#479) and the
  // dialog-session generation (#477 part 2) come from one shared hook.
  const { busy, isPending, errors, run, openDialog, dismissDialog } = useDialogAction(DIALOG_SCOPES);
  const setPageError = errors.setPage;

  const [creating, setCreating] = useState(false); // F131: capture moved into a dialog
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  const createKey = useRef<string>(newId());

  // #625 — one edit object (id/version/all five fields) or null. Each list row
  // carries every field the dialog needs (unlike an async detail fetch), so
  // prefill is one atomic state assignment. The old synchronous active-target +
  // generation ref is now the shared hook's session (#703 `current()`).
  const [editForm, setEditForm] = useState<EditForm | null>(null);
  const [editWriteInFlight, setEditWriteInFlight] = useState(false);
  // Stable idempotency key per customer AND exact wire payload, rotated when
  // either the Version/fields or omitted-optionals shape changes. A confirmed
  // write still clears it immediately, before the refresh.
  const editKeys = useRef(new Map<string, { key: string; fingerprint: string }>());
  const editKeyFor = (id: string, fingerprint: string) => {
    const existing = editKeys.current.get(id);
    if (existing?.fingerprint === fingerprint) return existing.key;
    const fresh = { key: newId(), fingerprint };
    editKeys.current.set(id, fresh);
    return fresh.key;
  };
  const clearEditKey = (id: string) => editKeys.current.delete(id);
  useLatestLoad([isAdmin], (signal) => {
    setBalances(null);
    if (!isAdmin) return Promise.resolve();
    // The balances read sets no `busy` and the New customer trigger is not
    // gated on it, so this can reject with the form already open. Its failure
    // is the SCREEN's — nothing about the name and phone the user is typing.
    // A result that lands after the role dropped belongs to nobody (#1593).
    return listCustomerBalances()
      .then((b) => { if (!signal.aborted) setBalances(b); })
      .catch(() => { if (!signal.aborted) setPageError(i18n.t("customers:loadBalancesErrorMessage")); });
  });

  const outstandingFor = (customerId: string) => {
    if (balances === null) return null;
    const row = balances.items.find((b) => b.customerId === customerId);
    // No confirmed orders → nothing owed; render an explicit zero.
    return row?.outstandingMinorUnits ?? 0;
  };

  // Dismissal empties the form's slot and mutes the attempt still out, so a
  // late failure is not reported against a session the user reopened.
  const closeCreate = () => { setCreating(false); dismissDialog("create"); };

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    // The hook owns the re-entry guard, the beginAttempt and the catch/report;
    // this action does the write, rotates the key (RUN — the customer exists),
    // then gates the form reset and close on `current()` (#703).
    await run("create", async (current) => {
      await customerList.runWrite(async () => {
        await createCustomer({
          name, phone,
          email: email || undefined,
          address: address || undefined,
          note: note || undefined,
        }, createKey.current);
      });
      createKey.current = newId();
      if (!current()) return;
      setName(""); setPhone(""); setEmail(""); setAddress(""); setNote("");
      setCreating(false);
    });
  }

  // #625 — the row Edit button opens or REBINDS this dialog. `closeDisabled`
  // makes the entire background `inert` for the whole write+refresh window
  // (Dialog's own modal mechanism), so a live cross-record displacement is not
  // reachable through the real UI: there is no click that can reach a different
  // row while this one is in flight. `openDialog` claims a fresh session so a
  // superseded write's success cannot splice into the reopened one — defence in
  // depth against `closeDisabled` not staying true (a future relaxation, a
  // programmatic re-open), not a path this component exercises today (#501/#703).
  function openEdit(c: Customer) {
    openDialog("edit-customer");
    setEditForm({
      id: c.id, version: c.version, name: c.name, phone: c.phone,
      email: c.email ?? "", address: c.address ?? "", note: c.note ?? "",
    });
  }

  function closeEdit() {
    setEditForm(null);
    dismissDialog("edit-customer");
  }

  async function onSaveEdit(e: FormEvent) {
    e.preventDefault();
    const target = editForm;
    if (!target) return;
    // Run scope is the dialog's; the idempotency key stays per customer. The
    // hook owns beginAttempt and the catch/report (it drops an abandoned
    // attempt itself, so no `current()` guard around reporting). `current()`
    // replaces the old id/generation ref. The gate is UNREACHABLE through the
    // UI (`closeDisabled`) but kept as defence in depth (#501/#703).
    await run("edit-customer", async (current) => {
      setEditWriteInFlight(true);
      try {
        const body = {
          version: target.version,
          name: target.name,
          phone: target.phone,
          email: target.email || undefined,
          address: target.address || undefined,
          note: target.note || undefined,
        };
        await customerList.runWriteWithCommittedRow(async () => {
          await updateCustomer(target.id, body, editKeyFor(target.id, JSON.stringify(body)));
          // Clear the key the instant the WRITE is confirmed — before the
          // refresh — so a changed retry after a failed refresh cannot replay
          // this cached response (same contract as UsersPage's onUpdate/#163).
          clearEditKey(target.id);
          // The server's Version is now target.version + 1 (Update always
          // bumps exactly once). Rebind the form AND the hook's loaded row to
          // that COMMITTED value before it refreshes the complete loaded
          // window: a failed refresh leaves both on the real current Version,
          // including through a close+reopen of this same row.
          // Normalized exactly like Customer.Update on the server: required
          // fields trimmed, optional fields trimmed-then-null-if-blank.
          const committedVersion = target.version + 1;
          const normalizeOptional = (v: string): string | null => {
            const trimmed = v.trim();
            return trimmed === "" ? null : trimmed;
          };
          const normalizedName = target.name.trim();
          const normalizedPhone = target.phone.trim();
          const normalizedEmail = normalizeOptional(target.email);
          const normalizedAddress = normalizeOptional(target.address);
          const normalizedNote = normalizeOptional(target.note);
          const committedFields: Customer = {
            id: target.id, version: committedVersion, name: normalizedName, phone: normalizedPhone,
            email: normalizedEmail, address: normalizedAddress, note: normalizedNote,
          };
          if (current()) {
            setEditForm((prev) => (prev && prev.id === target.id ? {
              ...prev, version: committedVersion, name: normalizedName, phone: normalizedPhone,
              email: normalizedEmail ?? "", address: normalizedAddress ?? "", note: normalizedNote ?? "",
            } : prev));
          }
          return committedFields;
        });
        if (current()) closeEdit();
      } finally {
        setEditWriteInFlight(false);
      }
    });
  }

  return (
    <section>
      <div className="page-head">
        <h2>{t("title")}</h2>
        {/* #655 — withheld while the empty state below is offering this exact
            same action, so there is one "New customer" button on screen, not
            two with an identical accessible name. */}
        {customers !== null && customers.length > 0 && (
          <button type="button" onClick={() => { openDialog("create"); setCreating(true); }}>
            <Plus size={16} aria-hidden /> {t("newCustomerButton")}
          </button>
        )}
      </div>

      <Dialog open={creating} title={t("newCustomerButton")} onClose={closeCreate}
        actions={(
          <DialogActions>
            <button type="button" className="link" onClick={closeCreate}>{tc("cancel")}</button>
            <BusyButton variant="contained" type="submit" busy={busy}>{t("addCustomerButton")}</BusyButton>
          </DialogActions>
        )}
        formProps={{ onSubmit: onCreate }}
      >
        <Stack spacing={2}>
          <TextField
            label={t("nameFieldLabel")}
            value={name}
            slotProps={{ htmlInput: { required: true } }}
            onChange={(e) => setName(e.target.value)}
          />
          <TextField
            label={t("phoneFieldLabel")}
            value={phone}
            slotProps={{ htmlInput: { required: true } }}
            onChange={(e) => setPhone(e.target.value)}
          />
          <TextField
            label={t("emailFieldLabel")}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <TextField
            label={t("addressFieldLabel")}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />
          <TextField
            label={t("noteFieldLabel")}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <DialogError errors={errors} scope="create" />
        </Stack>
      </Dialog>

      {/* #625 — closeDisabled covers the write AND its post-write refresh:
          closing/reopening the SAME record mid-flight would load data that
          predates the write, and the write's own completion is then discarded
          by the bumped generation, leaving the reopened dialog stuck stale
          until closed and reopened again post-settle (Dialog's own #609
          precedent). */}
      <Dialog
        open={editForm !== null}
        title={t("editCustomerTitle", { name: editForm?.name ?? "" })}
        onClose={closeEdit}
        closeDisabled={editWriteInFlight}
        actions={editForm && (
          <DialogActions>
            <button type="button" className="link" disabled={editWriteInFlight} onClick={closeEdit}>
              {tc("cancel")}
            </button>
            <BusyButton variant="contained" type="submit" disabled={busy}
              busy={isPending("edit-customer")}>{tc("save")}</BusyButton>
          </DialogActions>
        )}
        formProps={{ onSubmit: onSaveEdit }}
      >
        {editForm && (
          <Stack spacing={2}>
            {/* #625 review round 2 — disabled while the write OR its refresh
                is in flight: without this, keystrokes made after Save land in
                editForm/state but are silently discarded (the request already
                snapshotted `target`), and the field APPEARS live while the
                edit it holds cannot go anywhere. */}
            <TextField
              label={t("nameFieldLabel")}
              value={editForm.name}
              disabled={editWriteInFlight}
              slotProps={{ htmlInput: { required: true } }}
              onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
            />
            <TextField
              label={t("phoneFieldLabel")}
              value={editForm.phone}
              disabled={editWriteInFlight}
              slotProps={{ htmlInput: { required: true } }}
              onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
            />
            <TextField
              label={t("emailFieldLabel")}
              type="email"
              value={editForm.email}
              disabled={editWriteInFlight}
              onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
            />
            <TextField
              label={t("addressFieldLabel")}
              value={editForm.address}
              disabled={editWriteInFlight}
              onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
            />
            <TextField
              label={t("noteFieldLabel")}
              value={editForm.note}
              disabled={editWriteInFlight}
              onChange={(e) => setEditForm({ ...editForm, note: e.target.value })}
            />
            <DialogError errors={errors} scope="edit-customer" />
          </Stack>
        )}
      </Dialog>

      {/* Unconditional since #479. The `!creating` guard this replaces was the
          #474 complaint one screen over: with a single slot, dismissing a
          failed create MOVED its message out here, where it reads as a
          screen-level failure about nothing the user is looking at. The
          dialog's message now lives in a slot only the dialog renders, so
          there is nothing here to double up on or to inherit. */}
      {errors.page && <p className="error">{errors.page}</p>}
      {customerList.error && <p className="error">{customerList.error}</p>}

      {customers === null ? (
        <p className="muted">{tc("loading")}</p>
      ) : customers.length === 0 ? (
        <EmptyState icon={Users} message={t("noCustomersMessage")}
          action={{ label: t("newCustomerButton"), onClick: () => { openDialog("create"); setCreating(true); } }} />
      ) : (
        <ListInspectorPane
          tableLabel={t("title")}
          onClearSelection={() => setSelectedId(null)}
          table={(
            <LedgerTableContainer scrollHint="columnsAndRows">
              <Table size="small" sx={{
                "& :is(th, td):nth-child(n+3):nth-child(-n+5), & :is(th, td):last-child": {
                  display: { xs: "none", md: "table-cell" },
                },
              }}>
                <TableHead>
                  <TableRow>
                    <TableCell sx={STICKY_TABLE_HEAD_SX}>{t("nameHeader")}</TableCell>
                    <TableCell sx={STICKY_TABLE_HEAD_SX}>{t("phoneHeader")}</TableCell>
                    <TableCell sx={STICKY_TABLE_HEAD_SX}>{t("emailHeader")}</TableCell>
                    <TableCell sx={STICKY_TABLE_HEAD_SX}>{t("addressHeader")}</TableCell>
                    <TableCell sx={STICKY_TABLE_HEAD_SX}>{t("noteHeader")}</TableCell>
                    {isAdmin && <TableCell align="right" sx={STICKY_TABLE_HEAD_SX}>{t("outstandingHeader")}</TableCell>}
                    <TableCell sx={STICKY_TABLE_HEAD_SX}></TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {customers.map((c) => (
                    <TableRow key={c.id} {...selectableRowProps(c.id === selectedId, () => setSelectedId(c.id))}>
                      <TableCell sx={NOWRAP}>
                        {canSeeSales
                          ? <Link className="link" to={`/sales?customerId=${c.id}`}>{c.name}</Link>
                          : c.name}
                      </TableCell>
                      <TableCell sx={NOWRAP}>{c.phone}</TableCell>
                      <TableCell>{c.email ?? "—"}</TableCell>
                      <TableCell>{c.address ?? "—"}</TableCell>
                      <TableCell>{c.note ?? "—"}</TableCell>
                      {isAdmin && (
                        <TableCell align="right" sx={NOWRAP}>
                          {balances === null || outstandingFor(c.id) === null
                            ? "…"
                            : fmt.money(outstandingFor(c.id)!, balances.currencyCode, balances.currencyMinorUnit)}
                        </TableCell>
                      )}
                      <TableCell sx={NOWRAP}>
                        <Stack direction="row" spacing={1} sx={{ flexWrap: "nowrap", alignItems: "center" }}>
                          <button type="button" className="link" onClick={() => openEdit(c)}>
                            <Pencil size={14} aria-hidden /> {t("editButton")}
                          </button>
                        </Stack>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </LedgerTableContainer>
          )}
          inspector={(
            <RecordInspector
              ariaLabel={tc("inspectorLabel", { entity: t("entitySingular") })}
              title={selectedCustomer?.name}
              emptyMessage={tc("inspectorEmptyPrompt")}
              fields={selectedCustomer ? [
                { label: t("phoneHeader"), value: selectedCustomer.phone ?? "—" },
                { label: t("emailFieldLabel"), value: selectedCustomer.email ?? "—" },
                { label: t("addressFieldLabel"), value: selectedCustomer.address ?? "—" },
                { label: t("noteFieldLabel"), value: selectedCustomer.note ?? "—" },
                ...(isAdmin ? [{
                  label: t("outstandingHeader"),
                  value: balances === null || outstandingFor(selectedCustomer.id) === null
                    ? "…"
                    : fmt.money(outstandingFor(selectedCustomer.id)!, balances.currencyCode, balances.currencyMinorUnit),
                }] : []),
              ] : undefined}
              actions={selectedCustomer ? { primary: (
                <button type="button" className="link" onClick={() => openEdit(selectedCustomer)}>
                  <Pencil size={14} aria-hidden /> {t("editButton")}
                </button>
              ) } : undefined}
            />
          )}
        />
      )}

      {customerList.canLoadMore && (
        // Rendered from canLoadMore, which folds in `loading`: the control is
        // withdrawn for the duration of its own flight, so two rapid clicks
        // cannot append the same page twice.
        <button className="link" onClick={() => void customerList.loadMore()}>
          {t("loadMoreButton")}
        </button>
      )}
    </section>
  );
}
