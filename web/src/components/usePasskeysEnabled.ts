import { useEffect } from "react";
import { useAuth } from "../auth/useAuth";
import { usePasskeysAvailability } from "./PasskeysAvailability";

// #1443 — thin read of PasskeysAvailabilityProvider for step-up screens
// (Users, Connect). Requests the session check only when the token carries
// the passkey claim and no session answer is known or in flight yet.
export function usePasskeysEnabled() {
  const { isAuthenticated, hasPasskey } = useAuth();
  const { enabled, ensureChecked, recordOff } = usePasskeysAvailability();
  const shouldCheck = isAuthenticated && hasPasskey;

  useEffect(() => {
    if (shouldCheck) ensureChecked();
  }, [shouldCheck, ensureChecked]);

  return { passkeysOff: enabled === false, markPasskeysOff: recordOff };
}
