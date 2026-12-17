import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { errText } from "../lib/errText";

// #469 — one implementation of the async discipline PR #467 arrived at over 11
// review rounds, instead of the four homegrown variants (StockPage, AuditPage,
// FeedPage, ReportsPage) and the four screens that had none.
// The rule everything below serves: THE VIEW BELONGS TO THE NEWEST USER
// INTENT. Every load claims a monotonic ticket at the moment the user asks for
// it, and touches state only while it still holds the current one — checked
// after EVERY await, in the failure path as much as the success path, because
// a superseded request's rejection is exactly as stale as its response and
// painting it over a healthy view is the bug users actually reported.
// Consequences that are easy to get wrong and are pinned by tests:
//   * `loading` belongs to the ticket holder, so a superseded settle cannot
//     clear a flag it no longer owns (a stuck spinner is the failure mode).
//   * `error` is raised only by the current ticket and cleared by ANY
//     successful load, so an error can never outlive the condition that
//     caused it (SalesPage bricked its whole screen this way).
//   * A failed load empties the rows rather than leaving the previous
//     window's under the new filter — empty is honest, stale is not.
//   * `runWrite` claims its ticket BEFORE the write starts, so a filter change
//     made while the write is in flight is newer intent and wins; the write's
//     own refresh stands down (FeedPage had this backwards and repainted the
//     old filter's rows over the new ones).
// Filter changes are expressed as a new `fetchPage` identity: screens build it
// with useCallback over their filter state, exactly as AuditPage and FeedPage
// already did, so "the filter changed" and "reload from the top" are the same
// event and cannot drift apart.
// Some endpoints answer with an envelope rather than a bare array — the
// expenses list carries the period total and its currency. That figure needs
// the SAME ticket protection as the rows: a stale total under the new month's
// picker reads as a legitimate number for the wrong period.
export type PageResult<T, M> = T[] | { items: T[]; meta: M };

// A list whose every page is rows already held would otherwise walk it end to
// end in one tap. The ceiling bounds that; reaching it reports no new rows,
// which the caller reads as "stay where you are".
const MAX_DUPLICATE_PAGES = 5;

export type LoadMoreResult =
  | { status: "loaded"; rows: number }
  | { status: "refused" }
  | { status: "dropped" };

type WindowRefreshOutcome =
  | { status: "applied" }
  | { status: "stale" }
  | { status: "failed"; error: unknown };

export function usePagedList<T extends { id: string }, M = never>({
  fetchPage,
  pageSize,
  // Most screens show a fixed translated sentence instead of the server's
  // text; the default keeps the server detail for those that want it.
  errorText: formatError = errText,
}: {
  fetchPage: (offset: number, limit: number) => Promise<PageResult<T, M>>;
  pageSize: number;
  errorText?: (err: unknown) => string;
}): {
  rows: T[] | null;
  meta: M | null;
  hasMore: boolean;
  canLoadMore: boolean;
  loading: boolean;
  reloading: boolean;
  error: string | null;
  loadMore: () => Promise<LoadMoreResult>;
  runWrite: <R>(write: () => Promise<R>) => Promise<R>;
  runWriteWithCommittedRow: (write: () => Promise<T>) => Promise<T>;
  reload: () => Promise<void>;
} {
  const [rows, setRows] = useState<T[] | null>(null);
  const [meta, setMeta] = useState<M | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  // A REPLACE is in flight, as opposed to an EXTEND: screens that hide the
  // previous window mid-change need to tell the two apart, because blanking
  // during a load-more would hide the very rows being extended.
  const [reloading, setReloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const req = useRef(0);
  // Mirrors of state that callbacks must read WITHOUT re-subscribing: a
  // useCallback closed over `rows`/`loading` would be stale by the time an
  // event handler fires, and adding them as deps would rebuild `loadMore` on
  // every page — which the load effect below would read as a filter change.
  const rowsRef = useRef<T[] | null>(null);
  // How many rows the SERVER has handed over for this window — the paging
  // cursor. Deliberately NOT rowsRef.current.length: dedupe can drop a whole
  // page (a page's worth of newer records lands between clicks and the next
  // offset page is entirely rows already shown), and a cursor derived from
  // unique rows would then never move again, walling off exactly the older
  // records paging exists to reach (codex review).
  const cursorRef = useRef(0);
  // How far the USER has asked to reach, which is not the same question. A
  // load-more superseded by a write never withdraws the click that started it,
  // and refreshing only to the settled cursor drops that page silently — the
  // written record can then land in the gap beyond the rebuilt window (#629).
  // Only an ask that is still reachable counts: a page the server refused is
  // answered, and re-issuing it on every later write would make one failed
  // fetch permanent.
  const requestedCursorRef = useRef(0);
  const loadingRef = useRef(false);
  // Rows the last completed load actually ADDED, for `loadMore` to report.
  const addedRef = useRef(0);
  // Held in a ref, deliberately NOT a dep of `load`: screens pass an inline
  // arrow (`errorText: () => t("…")`) whose identity changes every render, and
  // a dep would rebuild `load`, which the effect below reads as a filter
  // change — an infinite reload loop.
  const formatErrorRef = useRef(formatError);
  useLayoutEffect(() => { formatErrorRef.current = formatError; }, [formatError]);

  const setLoadingOwned = (seq: number, value: boolean, replace = false) => {
    if (seq !== req.current) return;
    loadingRef.current = value;
    setLoading(value);
    // `reloading` answers "may what is on screen belong to a window the user
    // has left?" — so ONLY a replacement moves it, and only in its own
    // direction. A load-more or a write starting says nothing about that
    // question, and clearing it there un-blanked the previous filter's rows
    // for the length of the POST (codex review).
    if (replace) setReloading(value);
  };

  // `seq` is claimed by the CALLER, before anything awaits, so the ticket
  // order matches the order the user asked in — not the order the network
  // happened to answer in.
  // Returns whether THIS call actually put rows on screen — callers that
  // report an outcome to the user need to know (HistoryPage's 409 path
  // says "the list has been reloaded", which is a lie when it has not).
  const load = useCallback(async (offset: number, seq: number): Promise<boolean> => {
    setLoadingOwned(seq, true, offset === 0);
    if (offset === 0) {
      // A replacement retires the previous window the moment it STARTS, not
      // when it lands. Both cursors describe how deep the user went under the
      // filter they have just left; leaving them standing lets a write that
      // supersedes this in-flight replacement walk the NEW filter to the OLD
      // filter's depth — pages nobody asked for, and a failure on one of them
      // empties a window whose first page was good. The rows on screen are
      // deliberately left alone: they are a presentation choice each screen
      // makes via `reloading`, whereas these two are server cursors and the
      // server has been asked to start over.
      cursorRef.current = 0;
      requestedCursorRef.current = 0;
    }
    try {
      const result = await fetchPage(offset, pageSize);
      if (seq !== req.current) return false;
      const page = Array.isArray(result) ? result : result.items;
      if (!Array.isArray(result)) setMeta(result.meta);
      // How many rows the LIST gained, which is not how many the server sent:
      // a row inserted between pages shifts every later offset, so a page can
      // be entirely rows already on screen. `rowsRef` is the same array the
      // updater below sees, kept in step on every write.
      const held = rowsRef.current;
      addedRef.current = offset === 0 || held === null
        ? page.length
        : page.filter((p) => !held.some((x) => x.id === p.id)).length;
      setRows((prev) => {
        const next = offset === 0 || prev === null
          ? page
          // Appending a re-served row blind duplicates a React key.
          : [...prev, ...page.filter((p) => !prev.some((x) => x.id === p.id))];
        rowsRef.current = next;
        return next;
      });
      cursorRef.current = offset === 0 ? page.length : cursorRef.current + page.length;
      // The ask this load answers is now served — and a replacement retires
      // any older window's ask outright.
      requestedCursorRef.current = cursorRef.current;
      setHasMore(page.length === pageSize);
      setError(null);
      return true;
    } catch (err) {
      if (seq !== req.current) return false;
      setError(formatErrorRef.current(err));
      // Only a failed REPLACEMENT empties the list: the rows still on screen
      // belong to a window the user has navigated away from, and the metadata
      // goes with them (a total that outlived its rows is the worst of both).
      // A failed EXTENSION says nothing about what is already shown — those
      // rows are still the current filter's, so they stay, and hasMore stays
      // put so the page can be retried (codex review).
      if (offset === 0) {
        rowsRef.current = [];
        cursorRef.current = 0;
        setRows([]);
        setMeta(null);
        setHasMore(false);
      }
      requestedCursorRef.current = cursorRef.current;
      return false;
    } finally {
      // The same `replace` this load claimed with: a completed replacement is
      // exactly what ends the blanking, and omitting it here left `reloading`
      // stuck on for good.
      setLoadingOwned(seq, false, offset === 0);
    }
  }, [fetchPage, pageSize]);

  const reload = useCallback(async () => {
    const seq = ++req.current;
    // The rows stay put for the duration and are replaced only when the new
    // page lands. Whether the previous window should be HIDDEN while it is
    // in flight is a presentation choice, not a correctness one, and it
    // differs per screen: AuditPage blanks its table ("no mislabeled rows"),
    // FeedPage must not, because its whole page — filter controls included —
    // is gated on having rows. Screens read `loading` and decide; blanking
    // here took Feed's own filters off the screen mid-change.
    // No setHasMore(false) either: `canLoadMore` already folds in `loading`,
    // so the pager is withdrawn for the whole reload. A mutation check proved
    // an explicit reset changed no observable behaviour, and an unpinned line
    // reads as a guarantee nothing is holding.
    await load(0, seq);
  }, [load]);

  // A new `fetchPage` identity IS a filter change.
  useEffect(() => { void reload(); }, [reload]);

  // Always the CURRENT render's reload, for the one caller that must re-read
  // under whatever filter is newest rather than the one it closed over.
  const reloadRef = useRef(reload);
  useLayoutEffect(() => { reloadRef.current = reload; }, [reload]);

  // What became of this page request; a screen paging by INDEX needs all three
  // apart (#915). `rows: 0` is how the LAST page announces itself, and that
  // count cannot come from `rows`, which React may not have rendered yet. A
  // `dropped` page is one nobody waits for, not a failure to show the reader.
  const loadMore = useCallback(async (): Promise<LoadMoreResult> => {
    if (loadingRef.current) return { status: "dropped" };
    const seq = ++req.current;
    // A full page that adds nothing is not the end of the list — it is the
    // offset having shifted under newer rows — so keep walking until the list
    // gains something or the server runs short. Reporting the server's own
    // count instead would move a reader onto a page with no rows on it.
    for (let page = 0; page < MAX_DUPLICATE_PAGES; page += 1) {
      requestedCursorRef.current = cursorRef.current + pageSize;
      const before = cursorRef.current;
      addedRef.current = 0;
      const landed = await load(cursorRef.current, seq);
      if (!landed) return seq === req.current ? { status: "refused" } : { status: "dropped" };
      const served = cursorRef.current - before;
      if (addedRef.current > 0 || served < pageSize) {
        return { status: "loaded", rows: addedRef.current };
      }
    }
    return { status: "loaded", rows: 0 };
  }, [load, pageSize]);

  // Re-fetch every page the user currently has, not just the newest one. A
  // reader who paged deeper to reach an old row and then corrected it must
  // not have the list snap back to page one, taking that row off screen
  // (StockPage learned this in #467). Bails the moment a newer intent claims
  // the ticket, so an abandoned walk stops issuing requests instead of
  // finishing them for nothing.
  const refreshWindow = useCallback(async (
    seq: number,
    preserveRowsOnError = false,
  ): Promise<WindowRefreshOutcome> => {
    const target = Math.max(cursorRef.current, requestedCursorRef.current, 1);
    let consumed = 0;
    const window = new Map<string, T>();
    let lastPageFull = false;
    for (let offset = 0; offset < target; offset += pageSize) {
      let result: PageResult<T, M>;
      try {
        result = await fetchPage(offset, pageSize);
      } catch (err) {
        // Same rule as `load`: a superseded page's failure is moot.
        if (seq !== req.current) return { status: "stale" };
        if (preserveRowsOnError) {
          // Some writes can construct the exact committed row before this
          // refresh. Keep that honest snapshot (and every page already
          // loaded) while the caller reports the read failure in its own UI.
          setReloading(false);
          return { status: "failed", error: err };
        }
        setError(formatErrorRef.current(err));
        rowsRef.current = [];
        cursorRef.current = 0;
        requestedCursorRef.current = 0;
        setRows([]);
        setMeta(null);
        setHasMore(false);
        // A failed replacement still ENDS the replacement — leaving the
        // blanking on would strand the screen on its loading state.
        setReloading(false);
        return { status: "failed", error: err };
      }
      if (seq !== req.current) return { status: "stale" };
      const page = Array.isArray(result) ? result : result.items;
      if (!Array.isArray(result)) setMeta(result.meta);
      // Keyed by id: an insert between the walk's own fetches shifts the
      // offsets and can re-serve a row already collected.
      for (const row of page) window.set(row.id, row);
      consumed += page.length;
      lastPageFull = page.length === pageSize;
      if (!lastPageFull) break;
    }
    if (seq !== req.current) return { status: "stale" };
    const next = [...window.values()];
    rowsRef.current = next;
    cursorRef.current = consumed;
    setRows(next);
    setHasMore(lastPageFull);
    setError(null);
    // This IS a replacement read: whatever is on screen now came from the
    // current filter, so any blanking a pending change raised can end.
    setReloading(false);
    return { status: "applied" };
  }, [fetchPage, pageSize]);

  const replaceLoadedRow = useCallback((committedRow: T) => {
    setRows((prev) => {
      if (prev === null || !prev.some((row) => row.id === committedRow.id)) return prev;
      // Same cardinality and order: replacing a row must not move the server
      // cursor or invent a row outside the loaded window.
      const next = prev.map((row) => row.id === committedRow.id ? committedRow : row);
      rowsRef.current = next;
      return next;
    });
  }, []);

  const runWrite = useCallback(async <R,>(write: () => Promise<R>): Promise<R> => {
    // Claimed BEFORE the write: everything the user does from here on is
    // newer intent than this refresh, and every read issued before it is
    // older. Owning `loading` from the same moment means a write that throws
    // cannot strand a spinner it invalidated.
    const seq = ++req.current;
    setLoadingOwned(seq, true);
    try {
      const result = await write();
      if (seq === req.current) {
        await refreshWindow(seq);
      } else {
        // Superseded mid-write. The newer filter owns the view — but its GET
        // may have both started AND completed before this write's transaction
        // committed, in which case its rows do not contain the mutation and
        // nothing would ever correct them (request start order is not commit
        // order). Re-read under whatever filter is newest NOW, which is the
        // current render's reload, not the one this call closed over.
        await reloadRef.current();
      }
      return result;
    } catch (err) {
      // A rejection does not mean nothing committed: a screen's callback can
      // POST successfully and then fail on a follow-up read. So this path
      // needs BOTH re-reads the success path has —
      //   * still holding the ticket: replace the read the claim invalidated,
      //     or the discarded response leaves the screen stuck on its loading
      //     state until the user happens to change a filter;
      //   * superseded: re-read under the NEWEST filter, because that GET may
      //     have completed before the write committed and would otherwise
      //     omit the record for good (codex review).
      if (seq === req.current) await refreshWindow(seq);
      else await reloadRef.current();
      throw err;
    } finally {
      setLoadingOwned(seq, false);
    }
  }, [refreshWindow]);

  // Variant for writes whose response contract lets the screen construct the
  // exact committed row. It preserves runWrite's ticket-before-await rule,
  // but lets a dialog keep that row and own a subsequent refresh error while
  // the hook still re-walks every page the user had loaded.
  const runWriteWithCommittedRow = useCallback(async (
    write: () => Promise<T>,
  ): Promise<T> => {
    const seq = ++req.current;
    setLoadingOwned(seq, true);
    try {
      let committedRow: T;
      try {
        committedRow = await write();
      } catch (err) {
        // A failed/ambiguous write invalidates older reads exactly like
        // runWrite: re-read the current intent before surfacing the error.
        if (seq === req.current) await refreshWindow(seq);
        else await reloadRef.current();
        throw err;
      }

      if (seq === req.current) {
        replaceLoadedRow(committedRow);
        const outcome = await refreshWindow(seq, true);
        if (outcome.status === "failed") throw outcome.error;
      } else {
        // Never paint the old write's row into a newer filter/window.
        await reloadRef.current();
      }
      return committedRow;
    } finally {
      setLoadingOwned(seq, false);
    }
  }, [refreshWindow, replaceLoadedRow]);

  return {
    rows,
    meta,
    hasMore,
    // Screens render the control from this, so "a load is running" and "the
    // pager is offered" cannot disagree.
    canLoadMore: hasMore && !loading,
    loading,
    reloading,
    error,
    loadMore,
    runWrite,
    runWriteWithCommittedRow,
    reload,
  };
}
