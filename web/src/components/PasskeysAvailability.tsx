import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { listPasskeys } from "../api/cluckwork";
import type { PasskeyList } from "../api/cluckwork";
import { useAuth } from "../auth/useAuth";

// 3 s covers a slow mobile/3G round-trip for the ~100 B passkeys JSON
// (including one 401 refresh) while showing the deadline banner before an
// Owner leaves Dashboard or Account.
export const PASSKEYS_CHECK_TIMEOUT_MS = 3_000;

interface ListWaiter {
  resolve: (list: PasskeyList) => void;
  reject: (err: unknown) => void;
}

interface InFlight {
  key: string;
  controller: AbortController;
  timeoutId: ReturnType<typeof setTimeout> | null;
  closed: boolean;
  hasCheckWaiter: boolean;
  waiters: Set<ListWaiter>;
}

// #1443 — single session owner for "can passkeys be used at this web address"
// and the sole production caller of GET /api/v1/auth/passkeys (keyed by the
// sign-in, mounted above the routes alongside RecoveryCodesProvider).
//
// Disagreement rule: within a sign-in, a live 404 Passkeys.Off (recordOff) is
// sticky and overrides every GET /api/v1/auth/passkeys answer (earlier,
// in-flight, or later) until a reload or a new sign-in; without one, the
// latest successful list enabled value wins, and a failed or timed-out read
// keeps any already-known answer (or settles enabled: null).
export interface PasskeysAvailability {
  enabled: boolean | null;
  settled: boolean;
  ensureChecked: () => void;
  loadList: (signal: AbortSignal) => Promise<PasskeyList>;
  recordOff: () => void;
}

const PasskeysAvailabilityContext = createContext<PasskeysAvailability | null>(null);

export function usePasskeysAvailability(): PasskeysAvailability {
  const ctx = useContext(PasskeysAvailabilityContext);
  if (!ctx) throw new Error("usePasskeysAvailability needs a PasskeysAvailabilityProvider above it.");
  return ctx;
}

export function PasskeysAvailabilityProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated, userId } = useAuth();
  const [generation, setGeneration] = useState(0);
  const sessionKey = isAuthenticated ? `${generation}:${userId ?? ""}` : null;
  const [answer, setAnswer] = useState<{ key: string; enabled: boolean | null } | null>(null);
  const [offKey, setOffKey] = useState<string | null>(null);

  const sessionKeyRef = useRef<string | null>(sessionKey);
  useLayoutEffect(() => { sessionKeyRef.current = sessionKey; }, [sessionKey]);
  const answerRef = useRef<{ key: string; enabled: boolean | null } | null>(answer);
  useLayoutEffect(() => { answerRef.current = answer; }, [answer]);
  const offKeyRef = useRef<string | null>(offKey);
  useLayoutEffect(() => { offKeyRef.current = offKey; }, [offKey]);
  const inFlightRef = useRef<InFlight | null>(null);

  const clearTimer = (entry: InFlight) => {
    if (entry.timeoutId !== null) {
      clearTimeout(entry.timeoutId);
      entry.timeoutId = null;
    }
  };

  const settleAvailability = useCallback((key: string, outcome: { ok: true; list: PasskeyList | undefined } | { ok: false }) => {
    if (sessionKeyRef.current !== key) return;
    const prev = answerRef.current;
    const next = outcome.ok && outcome.list != null
      ? { key, enabled: outcome.list.enabled }
      : prev !== null && prev.key === key && prev.enabled !== null
        ? prev
        : { key, enabled: null };
    answerRef.current = next;
    setAnswer(next);
  }, []);

  const finishEntry = useCallback((entry: InFlight, outcome: { ok: true; list: PasskeyList } | { ok: false; err: unknown }) => {
    if (entry.closed) return;
    entry.closed = true;
    clearTimer(entry);
    if (inFlightRef.current === entry) inFlightRef.current = null;
    settleAvailability(entry.key, outcome.ok ? { ok: true, list: outcome.list } : { ok: false });
    for (const w of entry.waiters) {
      if (outcome.ok) w.resolve(outcome.list);
      else w.reject(outcome.err);
    }
    entry.waiters.clear();
  }, [settleAvailability]);

  const cancelEntry = useCallback((entry: InFlight | null) => {
    if (!entry || entry.closed) return;
    entry.closed = true;
    clearTimer(entry);
    if (inFlightRef.current === entry) inFlightRef.current = null;
    entry.controller.abort();
    const err = new DOMException("Passkeys check aborted.", "AbortError");
    for (const w of entry.waiters) w.reject(err);
    entry.waiters.clear();
  }, []);

  const armTimeout = useCallback((entry: InFlight) => {
    if (entry.closed || entry.timeoutId !== null) return;
    entry.timeoutId = setTimeout(() => {
      entry.timeoutId = null;
      entry.hasCheckWaiter = false;
      if (entry.waiters.size === 0) {
        entry.controller.abort();
        finishEntry(entry, { ok: false, err: new DOMException("Passkeys check timed out.", "AbortError") });
      } else {
        // Settle the banner's wait without aborting the passkey list read Account is waiting on.
        settleAvailability(entry.key, { ok: false });
      }
    }, PASSKEYS_CHECK_TIMEOUT_MS);
  }, [finishEntry, settleAvailability]);

  // Keep named `function startEntry` inside useMemo so stepUpCallers.test.ts identifies PasskeysAvailabilityProvider.startEntry.
  const startEntry = useMemo(() => {
    function startEntry(key: string): InFlight {
      if (inFlightRef.current && inFlightRef.current.key !== key) cancelEntry(inFlightRef.current);
      const controller = new AbortController();
      const entry: InFlight = { key, controller, timeoutId: null, closed: false, hasCheckWaiter: false, waiters: new Set() };
      inFlightRef.current = entry;
      void listPasskeys(controller.signal).then(
        (list) => finishEntry(entry, { ok: true, list }),
        (err: unknown) => finishEntry(entry, { ok: false, err }),
      );
      return entry;
    }
    return startEntry;
  }, [cancelEntry, finishEntry]);

  useEffect(() => {
    if (isAuthenticated) return;
    setGeneration((g) => g + 1);
    answerRef.current = null;
    offKeyRef.current = null;
    setAnswer(null);
    setOffKey(null);
  }, [isAuthenticated]);

  useEffect(() => {
    const activeKey = sessionKey;
    return () => {
      if (inFlightRef.current && (activeKey === null || inFlightRef.current.key === activeKey)) {
        cancelEntry(inFlightRef.current);
      }
    };
  }, [sessionKey, cancelEntry]);

  const ensureChecked = useCallback(() => {
    if (sessionKey === null) return;
    if (offKeyRef.current === sessionKey || answerRef.current?.key === sessionKey) return;
    const entry = inFlightRef.current?.key === sessionKey ? inFlightRef.current : startEntry(sessionKey);
    entry.hasCheckWaiter = true;
    armTimeout(entry);
  }, [sessionKey, armTimeout, startEntry]);

  const loadList = useCallback((signal: AbortSignal): Promise<PasskeyList> => {
    if (signal.aborted) return Promise.reject(new DOMException("Passkeys check aborted.", "AbortError"));
    const key = sessionKeyRef.current;
    if (key === null) return Promise.reject(new DOMException("Passkeys check aborted.", "AbortError"));
    const entry = inFlightRef.current?.key === key ? inFlightRef.current : startEntry(key);
    return new Promise<PasskeyList>((resolve, reject) => {
      const cleanup = () => signal.removeEventListener("abort", onAbort);
      const waiter: ListWaiter = {
        resolve: (list) => { cleanup(); resolve(list); },
        reject: (err) => { cleanup(); reject(err); },
      };
      const onAbort = () => {
        entry.waiters.delete(waiter);
        if (entry.waiters.size === 0 && !entry.hasCheckWaiter) cancelEntry(entry);
        reject(new DOMException("Passkeys check aborted.", "AbortError"));
      };
      entry.waiters.add(waiter);
      signal.addEventListener("abort", onAbort, { once: true });
    });
  }, [cancelEntry, startEntry]);

  const recordOff = useCallback(() => {
    const key = sessionKeyRef.current;
    if (key === null) return;
    offKeyRef.current = key;
    setOffKey(key);
    const current = inFlightRef.current;
    if (current?.key === key) {
      current.hasCheckWaiter = false;
      clearTimer(current);
      if (current.waiters.size === 0) cancelEntry(current);
    }
  }, [cancelEntry]);

  const isOff = sessionKey !== null && offKey === sessionKey;
  const hasAnswer = sessionKey !== null && answer !== null && answer.key === sessionKey;
  const settled = sessionKey === null || isOff || hasAnswer;
  const enabled: boolean | null =
    sessionKey === null ? null
    : isOff ? false
    : hasAnswer ? answer.enabled
    : null;

  const value = useMemo<PasskeysAvailability>(
    () => ({ enabled, settled, ensureChecked, loadList, recordOff }),
    [enabled, settled, ensureChecked, loadList, recordOff],
  );

  return (
    <PasskeysAvailabilityContext.Provider value={value}>
      {children}
    </PasskeysAvailabilityContext.Provider>
  );
}
