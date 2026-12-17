// #1215 file split — the popup footer: the stable `slots.paper` renderer that
// hosts the pinned choice, the listbox, the aria-live region and the status /
// retry / Load more / Clear controls. `PickerPaper` is a module-level component
// so `Autocomplete` keeps one stable identity across renders, reading live
// footer values from `PickerFooterContext`.

import Paper from "@mui/material/Paper";
import type { PaperProps } from "@mui/material/Paper";
import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import type React from "react";
import type { TFunction } from "i18next";
import type { DiscoveryState } from "./types";
import type { NamedEntity } from "./engineTypes";

/** Everything the footer renderer reads; provided via PickerFooterContext. */
interface PickerFooterData {
  t: TFunction<"namedEntityPicker">;
  showLoading: boolean;
  d: DiscoveryState<NamedEntity>;
  disabled: boolean;
  required: boolean;
  committedEntity: NamedEntity | null;
  unavailable: boolean;
  retry: () => Promise<void>;
  loadMore: () => Promise<void>;
  retryUnavailable: () => Promise<void>;
  clearSelection: () => void;
  liveMessage: string;
  pinnedChoice?: ReactNode;
}

export const PickerFooterContext = createContext<PickerFooterData | null>(null);

/**
 * Stable `slots.paper` component for `Autocomplete`. Because this component has
 * a single module-level identity, `Autocomplete` never remounts the popup
 * subtree (including the stable `aria-live` region, US3 T034) on a keystroke.
 */
export function PickerPaper({ children, ...paperProps }: PaperProps): React.ReactElement {
  const f = useContext(PickerFooterContext);
  if (f === null) throw new Error("PickerPaper needs a PickerFooterContext.Provider above it.");
  return (
    <Paper {...paperProps}>
      {f.pinnedChoice}
      {children}
      <div className="named-picker-meta">
        {/* US3 (T034): a STABLE mounted aria-live region — the SAME node
            across loading/results/error transitions — so assistive tech
            announces the picker's state without the visible spans being
            re-created (and without moving focus off the input). It is
            deliberately NOT role="status": the transient loading span
            below owns that role for the visible UI, and a second
            [role=status] would make getByRole("status") ambiguous. Its
            text mirrors the state for screen readers. */}
        <span className="named-picker-live" aria-live="polite" aria-atomic="true" aria-busy={f.showLoading || undefined}>
          {f.liveMessage}
        </span>
        {f.showLoading && <span className="named-picker-status" role="status">{f.t("loading")}</span>}
        {f.d.phase === "empty" && <span className="named-picker-status" role="status">{f.t("noResults")}</span>}
        {f.d.phase === "replacement-error" && (
          <span className="named-picker-status" role="alert">{f.t("searchFailed")}</span>
        )}
        {f.d.phase === "replacement-error" && (
          <button type="button" className="named-picker-retry link" onClick={() => void f.retry()} disabled={f.disabled}>
            {f.t("retry")}
          </button>
        )}
        {f.d.phase === "extension-error" && (
          <span className="named-picker-status" role="alert">{f.t("loadMoreFailed")}</span>
        )}
        {f.d.phase === "extension-error" && (
          <button type="button" className="named-picker-retry link" onClick={() => void f.retry()} disabled={f.disabled}>
            {f.t("retry")}
          </button>
        )}
        {f.d.hasMore && (
          <button type="button" className="named-picker-loadmore link" onClick={() => void f.loadMore()} disabled={f.showLoading || f.disabled}>
            {f.t("loadMore")}
          </button>
        )}
        {/* US3 (T034/T038): an unavailable exact identity (scoped 404 /
            transport failure on the exact GET) renders the translated
            unavailable label and a keyboard-reachable Retry — never a raw
            ID or a first-result substitution. The Retry re-runs the exact
            read; focus returns to the input on success. */}
        {f.unavailable && (
          <span className="named-picker-status" role="alert">{f.t("unavailable")} — {f.t("unavailableExplanation")}</span>
        )}
        {/* Deliberately NOT gated on `disabled` (US3 remediation): Retry
            re-resolves a FIXED identity via the exact GET, not ordinary
            discovery/selection, which stays disabled above. */}
        {f.unavailable && (
          <button type="button" className="named-picker-retry link" onClick={() => void f.retryUnavailable()}>
            {f.t("retry")}
          </button>
        )}
        {!f.required && f.committedEntity && !f.disabled && (
          <button type="button" className="named-picker-clear link" onClick={f.clearSelection}>
            {f.t("clear")}
          </button>
        )}
      </div>
    </Paper>
  );
}
