import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { listPasskeys } from "../api/cluckwork";
import { useAuth } from "../auth/useAuth";
import { useLatestLoad } from "./useLatestLoad";

// #1443 — session-scoped passkey availability cache shared across routes
// (Dashboard, Account, and live 404 Passkeys.Off latches). Lives above the
// routes alongside RecoveryCodesProvider so the Owner deadline banner reads
// GET /api/v1/auth/passkeys at most once per sign-in or credentialKey change,
// not once per page mount, and clears on sign-out or credential change.
interface PasskeysAvailability {
  // true: server confirmed passkeys enabled for this sessionKey (and no live 404).
  // false: server answered enabled: false or a live 404 Passkeys.Off occurred.
  // null: not yet checked, still loading, or the read failed.
  enabled: boolean | null;
  ensureChecked: () => void;
  recordEnabled: (enabled: boolean) => void;
  recordOff: () => void;
}

const NOOP_AVAILABILITY: PasskeysAvailability = {
  enabled: null,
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

  const load = useLatestLoad([shouldFetch, sessionKey], async (signal) =>
    shouldFetch ? { key: sessionKey, enabled: (await listPasskeys(signal)).enabled } : null,
  );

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

  const enabled: boolean | null =
    sessionKey === null ? null
    : offKey === sessionKey ? false
    : hasRecorded ? recorded.enabled
    : shouldFetch && !load.loading && load.error === null && load.data?.key === sessionKey ? load.data.enabled
    : null;

  const value = useMemo<PasskeysAvailability>(
    () => ({ enabled, ensureChecked, recordEnabled, recordOff }),
    [enabled, ensureChecked, recordEnabled, recordOff],
  );

  return (
    <PasskeysAvailabilityContext.Provider value={value}>
      {children}
    </PasskeysAvailabilityContext.Provider>
  );
}
