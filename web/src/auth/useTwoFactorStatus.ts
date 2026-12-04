import { getTwoFactorStatus } from "../api/cluckwork";
import { useLatestLoad } from "../components/useLatestLoad";
import { useAuth } from "./useAuth";

export function useTwoFactorStatus(codesSettled: number, passkeysSettled = 0) {
  const { twoFactor, credentialKey } = useAuth();
  return useLatestLoad([codesSettled, twoFactor, credentialKey, passkeysSettled], getTwoFactorStatus);
}
