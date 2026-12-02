import { useCallback, useState } from "react";
import { listPasskeys } from "../api/cluckwork";
import { useAuth } from "../auth/useAuth";
import { useLatestLoad } from "./useLatestLoad";
import { usePasskeysAvailability } from "./PasskeysAvailability";

// #1443 — records a runtime 404 Passkeys.Off for the current credentialKey so
// a server config flip mid-session takes effect immediately without another
// read, and clears automatically on the next credential change.
export function usePasskeysOffLatch() {
  const { credentialKey } = useAuth();
  const { recordOff } = usePasskeysAvailability();
  const [offKey, setOffKey] = useState<string | null | undefined>(undefined);
  const markPasskeysOff = useCallback(() => {
    setOffKey(credentialKey);
    recordOff();
  }, [credentialKey, recordOff]);
  return { runtimeOff: offKey === credentialKey, markPasskeysOff };
}

// #1443 — reads whether passkeys are enabled at this web address once per page
// mount and credential change, skipping the request altogether when the token
// has no passkey claim.
export function usePasskeysEnabled() {
  const { isAuthenticated, hasPasskey, credentialKey } = useAuth();
  const shouldCheck = isAuthenticated && hasPasskey;
  const { runtimeOff, markPasskeysOff } = usePasskeysOffLatch();

  const load = useLatestLoad([shouldCheck, credentialKey], async (signal) =>
    shouldCheck ? (await listPasskeys(signal)).enabled : true,
  );

  const passkeysOff = shouldCheck && (load.data === false || runtimeOff);
  return { passkeysOff, markPasskeysOff };
}
