import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { listPasskeys } from "../api/cluckwork";
import { useAuth } from "../auth/useAuth";
import { useLatestLoad } from "./useLatestLoad";

// apiGet has no built-in request timeout, so the banner's own passkeys check
// bounds its wait here: a stalled GET /api/v1/auth/passkeys aborts and falls
// back to the two-factor-only banner instead of hiding the deadline for good.
export const PASSKEYS_CHECK_TIMEOUT_MS = 3_000;

function withTimeout<T>(
  signal: AbortSignal,
  ms: number,
  run: (combined: AbortSignal) => Promise<T>,
): Promise<T> {
  const timed = new AbortController();
  const onAbort = () => timed.abort();
  signal.addEventListener("abort", onAbort, { once: true });
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      timed.abort();
      reject(new DOMException("Passkeys check timed out.", "AbortError"));
    }, ms);
    const cleanup = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
    };
    run(timed.signal).then(
      (value) => { cleanup(); resolve(value); },
      (err: unknown) => { cleanup(); reject(err); },
    );
  });
}

// #1443 — session-scoped passkey availability cache shared across routes
// (Dashboard, Account, and live 404 Passkeys.Off latches). Lives above the
// routes alongside RecoveryCodesProvider so the Owner deadline banner reads
// GET /api/v1/auth/passkeys at most once per sign-in or credentialKey change,
// not once per page mount, and clears on sign-out or credential change.
interface PasskeysAvailability {
  // true: server confirmed passkeys enabled for this sessionKey (and no live 404).
  // false: server answered enabled: false or a live 404 Passkeys.Off occurred.
  // null: not yet checked, still loading, or the read failed/timed out.
  enabled: boolean | null;
  // true once this sessionKey has a known answer or its read failed/timed out,
  // so a waiting caller (Dashboard banner) can render once without swapping text.
  settled: boolean;
  ensureChecked: () => void;
  recordEnabled: (enabled: boolean) => void;
  recordOff: () => void;
}

const NOOP_AVAILABILITY: PasskeysAvailability = {
  enabled: null,
  settled: true,
  ensureChecked: () => {},
  recordEnabled: () => {},
  recordOff: () => {},
};

const PasskeysAvailabilityContext = createContext<PasskeysAvailability>(NOOP_AVAILABILITY);

export function usePasskeysAvailability(): PasskeysAvailability {
  return useContext(PasskeysAvailabilityContext);
}

export function PasskeysAvailabilityProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated, credentialKey } = useAuth();
  const [generation, setGeneration] = useState(0);
  const sessionKey = isAuthenticated ? `${generation}:${credentialKey ?? ""}` : null;
  const [requestedKey, setRequestedKey] = useState<string | null>(null);
  const [recorded, setRecorded] = useState<{ key: string; enabled: boolean } | null>(null);
  const [offKey, setOffKey] = useState<string | null>(null);

  useEffect(() => {
    if (isAuthenticated) return;
    setGeneration((g) => g + 1);
    setRequestedKey(null);
    setRecorded(null);
    setOffKey(null);
  }, [isAuthenticated]);

  const hasRecorded = recorded !== null && recorded.key === sessionKey;
  const shouldFetch = sessionKey !== null && requestedKey === sessionKey && !hasRecorded && offKey !== sessionKey;

  const load = useLatestLoad([shouldFetch, sessionKey], async (signal): Promise<{ key: string; enabled: boolean | null } | null> => {
    if (!shouldFetch) return null;
    try {
      const res = await withTimeout(signal, PASSKEYS_CHECK_TIMEOUT_MS, (s) => listPasskeys(s));
      return { key: sessionKey, enabled: res.enabled };
    } catch {
      return { key: sessionKey, enabled: null };
    }
  });

  const ensureChecked = useCallback(() => {
    if (sessionKey === null) return;
    setRequestedKey((prev) => (prev === sessionKey ? prev : sessionKey));
  }, [sessionKey]);

  const recordEnabled = useCallback((enabled: boolean) => {
    if (sessionKey === null) return;
    setRecorded({ key: sessionKey, enabled });
  }, [sessionKey]);

  const recordOff = useCallback(() => {
    if (sessionKey === null) return;
    setOffKey(sessionKey);
  }, [sessionKey]);

  const loadSettled = shouldFetch && !load.loading && load.data?.key === sessionKey;
  const settled = sessionKey === null || offKey === sessionKey || hasRecorded || loadSettled;
  const enabled: boolean | null =
    sessionKey === null ? null
    : offKey === sessionKey ? false
    : hasRecorded ? recorded.enabled
    : loadSettled ? load.data!.enabled
    : null;

  const value = useMemo<PasskeysAvailability>(
    () => ({ enabled, settled, ensureChecked, recordEnabled, recordOff }),
    [enabled, settled, ensureChecked, recordEnabled, recordOff],
  );

  return (
    <PasskeysAvailabilityContext.Provider value={value}>
      {children}
    </PasskeysAvailabilityContext.Provider>
  );
}
