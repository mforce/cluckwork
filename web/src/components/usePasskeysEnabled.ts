import { useCallback, useState } from "react";
import { listPasskeys } from "../api/cluckwork";
import { useAuth } from "../auth/useAuth";
import { useLatestLoad } from "./useLatestLoad";

// #1443 — reads whether passkeys are enabled at this web address once per page
// mount and credential change, skipping the request altogether when the token
// has no passkey claim. Also records a runtime 404 Passkeys.Off so a config
// flip mid-session takes effect immediately without another read.
export function usePasskeysEnabled() {
  const { isAuthenticated, hasPasskey, credentialKey } = useAuth();
  const shouldCheck = isAuthenticated && hasPasskey;
  const [offKey, setOffKey] = useState<string | null | undefined>(undefined);

  const load = useLatestLoad([shouldCheck, credentialKey], async (signal) =>
    shouldCheck ? (await listPasskeys(signal)).enabled : true,
  );

  const markPasskeysOff = useCallback(() => {
    setOffKey(credentialKey);
  }, [credentialKey]);

  const passkeysOff = shouldCheck && (load.data === false || offKey === credentialKey);
  return { passkeysOff, markPasskeysOff };
}
