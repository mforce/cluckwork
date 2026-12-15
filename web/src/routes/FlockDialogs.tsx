import { useId } from "react";
import type { Dispatch, FormEvent, SetStateAction } from "react";
import { useTranslation } from "react-i18next";
import { DialogActions, Stack, TextField } from "@mui/material";
import { createFlock, recordBirdMovement, updateFlock } from "../api/cluckwork";
import type { BirdMovement, Flock } from "../api/cluckwork";
import { isVersionConflict } from "../api/client";
import { BusyButton } from "../components/BusyButton";
import { Dialog } from "../components/Dialog";
import { DialogError } from "../components/DialogError";
import { NumberField } from "../components/NumberField";
import type { DialogErrors } from "../components/useDialogErrors";
import { usePagedList } from "../components/usePagedList";
import i18n from "../i18n";
import { flockMovementLabel } from "../i18n/enums";

export interface FlockEditForm {
  id: string;
  version: number;
  name: string;
  breed: string;
  placementDate: string;
  initialCount: number;
}

export const toEditForm = (f: Flock): FlockEditForm => ({
  id: f.id,
  version: f.version,
  name: f.name,
  breed: f.breed,
  placementDate: f.placementDate,
  initialCount: f.initialCount,
});

// The three write dialogs of the flocks screen (F131/#703) and their submit
// handlers. All dialog state, the flight guard and the write discipline stay
// on FlocksPage — this renders from it, so the dialogs share the page's one
// useDialogAction session and message slots (#703) and each renders its own
// failure through its own slot (#479).
export function FlockDialogs({
  creating, setCreating,
  editForm, setEditForm,
  isAdmin,
  recording, setRecording,
  busy,
  isPending,
  errors,
  run,
  commit,
  clearKey,
  refreshFlocks,
  ledger,
  ledgerFlockId,
  today,
  name, setName,
  breed, setBreed,
  placed, setPlaced,
  count, setCount,
  mvDate, setMvDate,
  mvType, setMvType,
  mvQty, setMvQty,
  mvNote, setMvNote,
  closeCreate,
  closeEdit,
  closeRecordMovement,
}: {
  creating: boolean; setCreating: Dispatch<SetStateAction<boolean>>;
  editForm: FlockEditForm | null; setEditForm: Dispatch<SetStateAction<FlockEditForm | null>>;
  isAdmin: boolean;
  recording: boolean; setRecording: Dispatch<SetStateAction<boolean>>;
  busy: boolean;
  isPending: (scope: string) => boolean;
  errors: DialogErrors;
  run: <T>(scope: string, action: (current: () => boolean) => Promise<T>) => Promise<T | undefined>;
  commit: (keyScope: string, action: (key: string) => Promise<unknown>, fingerprint?: string) => Promise<void>;
  clearKey: (scope: string) => void;
  refreshFlocks: () => Promise<Flock[]>;
  ledger: ReturnType<typeof usePagedList<BirdMovement>>;
  ledgerFlockId: string | null;
  today: string;
  name: string; setName: Dispatch<SetStateAction<string>>;
  breed: string; setBreed: Dispatch<SetStateAction<string>>;
  placed: string; setPlaced: Dispatch<SetStateAction<string>>;
  count: number; setCount: Dispatch<SetStateAction<number>>;
  mvDate: string; setMvDate: Dispatch<SetStateAction<string>>;
  mvType: string; setMvType: Dispatch<SetStateAction<string>>;
  mvQty: number; setMvQty: Dispatch<SetStateAction<number>>;
  mvNote: string; setMvNote: Dispatch<SetStateAction<string>>;
  closeCreate: () => void;
  closeEdit: () => void;
  closeRecordMovement: () => void;
}) {
  const { t } = useTranslation("flocks");
  const { t: tc } = useTranslation("common");
  // NumberField owns its own input, so labels point at it by id (#250).
  const fieldId = useId();
  const idFor = (name: string) => `${fieldId}-${name}`;
  const patch = (fields: Partial<FlockEditForm>) =>
    setEditForm((prev) => (prev ? { ...prev, ...fields } : prev));

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    await run("create", async (current) => {
      await commit("create-flock", (key) =>
        createFlock({ name, breed, placementDate: placed, initialCount: count }, key));
      // Superseded: the flock exists and the list shows it, but the form and
      // its dialog belong to whatever session is on screen now (#703).
      if (!current()) return;
      setName("");
      setBreed("");
      setPlaced(today);
      setCount(100);
      setCreating(false);
    });
  }

  async function onSaveEdit(e: FormEvent) {
    e.preventDefault();
    const target = editForm;
    if (target === null) return;
    const { id, ...body } = target;
    const keyScope = `update:${id}`;
    // Defer the rebind state update until `run` clears `busy`: with inputs
    // disabled while `busy`, flipping `focusKey` inside `run` fires Dialog's
    // focus effect before the inputs re-enable and parks focus on Cancel.
    let rebound: FlockEditForm | null = null;
    // The run scope is the dialog's; the idempotency key stays per flock and
    // payload fingerprint so an unchanged retry replays after a failed refresh,
    // while an edited draft mints a fresh key instead of hitting key mismatch.
    await run("edit", async (current) => {
      try {
        await commit(keyScope, (key) => updateFlock(id, body, key), JSON.stringify(body));
      } catch (err) {
        if (!isVersionConflict(err, "Flock.VersionMismatch")) throw err;
        clearKey(keyScope);
        let fresh: Flock | undefined;
        try {
          fresh = (await refreshFlocks()).find((f) => f.id === id);
        } catch {
          throw new Error(i18n.t("flocks:conflictRebindFailedMessage"));
        }
        if (!fresh) throw new Error(i18n.t("flocks:conflictRebindFailedMessage"));
        if (!current()) return;
        rebound = toEditForm(fresh);
        throw new Error(i18n.t("flocks:conflictRebindMessage"));
      }
      if (!current()) return;
      setEditForm(null);
    });
    if (rebound !== null) setEditForm(rebound);
  }

  async function onRecordMovement(e: FormEvent) {
    e.preventDefault();
    if (!ledgerFlockId) return;
    const id = ledgerFlockId;
    await run("record-movement", async (current) => {
      await commit(`movement:${id}`, async (key) => {
        await ledger.runWrite(async () => {
          await recordBirdMovement(id, {
            date: mvDate, type: mvType, quantity: mvQty,
            note: mvNote || undefined,
          }, key);
        });
      });
      if (!current()) return;
      setMvQty(1);
      setMvNote("");
      setRecording(false);
    });
  }

  return (
    <>
      <Dialog open={creating && isAdmin} title={t("newFlockDialogTitle")} onClose={closeCreate}
        actions={(
          <DialogActions>
            <button type="button" className="link" onClick={closeCreate}>{tc("cancel")}</button>
            <BusyButton variant="contained" type="submit" busy={isPending("create")} disabled={busy}>{t("addFlockButton")}</BusyButton>
          </DialogActions>
        )}
        formProps={{ onSubmit: onCreate }}
      >
        <Stack spacing={2}>
          <TextField
            label={t("nameLabel")}
            value={name}
            slotProps={{ htmlInput: { maxLength: 100, required: true } }}
            onChange={(e) => setName(e.target.value)}
          />
          <TextField
            label={t("breedLabel")}
            value={breed}
            slotProps={{ htmlInput: { maxLength: 100, required: true } }}
            onChange={(e) => setBreed(e.target.value)}
          />
          <TextField
            label={t("placedLabel")}
            type="date"
            value={placed}
            slotProps={{ htmlInput: { max: today, required: true }, inputLabel: { shrink: true } }}
            onChange={(e) => setPlaced(e.target.value)}
          />
          {/* #250: sibling label, not wrapping — a <label> may not contain
              interactive content other than its own control, and the stepper
              carries two buttons. NumberField itself is out of this slice's
              scope (pair 3, #828), so it and its wrapper keep their existing
              markup unconverted. */}
          <div className="numfield-field">
            <label htmlFor={idFor("birds")}>{t("birdsLabel")}</label>
            <NumberField id={idFor("birds")} label={t("birdsLabel").toLowerCase()}
              value={count} onChange={setCount} min={1} />
          </div>
          <DialogError errors={errors} scope="create" />
        </Stack>
      </Dialog>

      {/* Editing is admin-only, so a role change mid-edit closes it. */}
      <Dialog
        open={editForm !== null && isAdmin}
        title={t("editFlockDialogTitle")}
        onClose={closeEdit}
        focusKey={editForm ? `${editForm.id}:${editForm.version}` : null}
        actions={(
          <DialogActions>
            <button type="button" className="link" onClick={closeEdit}>{tc("cancel")}</button>
            <BusyButton variant="contained" type="submit" busy={isPending("edit")} disabled={busy}>
              {tc("save")}
            </BusyButton>
          </DialogActions>
        )}
        formProps={{ onSubmit: onSaveEdit, noValidate: true }}
      >
        {/* noValidate: the row's save used to be a plain button — native
            constraint validation never ran on these fields. */}
        <Stack spacing={2}>
          <TextField
            label={t("editNameLabel")}
            value={editForm?.name ?? ""}
            disabled={busy}
            slotProps={{ htmlInput: { maxLength: 100 } }}
            onChange={(e) => patch({ name: e.target.value })}
          />
          <TextField
            label={t("editBreedLabel")}
            value={editForm?.breed ?? ""}
            disabled={busy}
            slotProps={{ htmlInput: { maxLength: 100 } }}
            onChange={(e) => patch({ breed: e.target.value })}
          />
          <TextField
            label={t("editPlacedLabel")}
            type="date"
            value={editForm?.placementDate ?? ""}
            disabled={busy}
            slotProps={{ htmlInput: { max: today }, inputLabel: { shrink: true } }}
            onChange={(e) => patch({ placementDate: e.target.value })}
          />
          <div className="numfield-field">
            <label htmlFor={idFor("edit-count")}>{t("editCountLabel")}</label>
            <NumberField id={idFor("edit-count")} label={t("editCountLabel").toLowerCase()}
              value={editForm?.initialCount ?? 0}
              disabled={busy}
              onChange={(v) => setEditForm((prev) => (prev
                ? { ...prev, initialCount: typeof v === "function" ? v(prev.initialCount) : v }
                : prev))}
              min={1} />
          </div>
          <DialogError errors={errors} scope="edit" />
        </Stack>
      </Dialog>

      {ledgerFlockId && (
            <Dialog open={recording && isAdmin} title={t("recordMovementDialogTitle")} onClose={closeRecordMovement}
              actions={(
                <DialogActions>
                  <button type="button" className="link" onClick={closeRecordMovement}>{tc("cancel")}</button>
                  <BusyButton variant="contained" type="submit"
                    busy={isPending("record-movement")}
                    disabled={busy || mvQty === 0}>
                    {t("recordButton")}
                  </BusyButton>
                </DialogActions>
              )}
              formProps={{ onSubmit: onRecordMovement }}
            >
              <Stack spacing={2}>
                <TextField
                  label={t("dateLabel")}
                  type="date"
                  value={mvDate}
                  slotProps={{ htmlInput: { max: today }, inputLabel: { shrink: true } }}
                  onChange={(e) => setMvDate(e.target.value)}
                />
                <TextField
                  select
                  label={t("typeLabel")}
                  value={mvType}
                  slotProps={{ select: { native: true }, inputLabel: { shrink: true } }}
                  onChange={(e) => setMvType(e.target.value)}
                >
                  <option value="Cull">{flockMovementLabel("Cull")}</option>
                  <option value="Adjustment">{flockMovementLabel("Adjustment")}</option>
                </TextField>
                {/* A cull removes at least one bird; an Adjustment counts both
                    ways (added or lost), so its floor is unbounded (#250). */}
                <div className="numfield-field">
                  <label htmlFor={idFor("mv-birds")}>{t("birdsLabel")}</label>
                  <NumberField id={idFor("mv-birds")} label={t("birdsLabel").toLowerCase()}
                    value={mvQty} onChange={setMvQty}
                    min={mvType === "Cull" ? 1 : Number.NEGATIVE_INFINITY} />
                </div>
                <TextField
                  label={t("noteLabel")}
                  value={mvNote}
                  slotProps={{ htmlInput: { maxLength: 500 } }}
                  onChange={(e) => setMvNote(e.target.value)}
                />
                <DialogError errors={errors} scope="record-movement" />
              </Stack>
            </Dialog>
      )}
    </>
  );
}
