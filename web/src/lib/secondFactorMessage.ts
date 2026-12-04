import { PROBLEM_TITLES, type ApiError } from "../api/client";
import i18n from "../i18n";

export const isAuthenticatorCode = (typed = "") => /^\d{6}$/.test(typed.replace(/ /g, ""));

function incorrectCodeMessage(authenticator: boolean): string {
  const message = i18n.t("auth:secondFactorIncorrect");
  return authenticator ? `${message} ${i18n.t("auth:secondFactorClockHint")}` : message;
}

export class IncorrectAuthenticatorCodeError extends Error {
  constructor(cause: ApiError) {
    super(incorrectCodeMessage(true), { cause });
  }
}

// #1274 "What a caller sees": the second-factor answers shared by the login
// code step, step-up and change-password. Null for any other error.
export function secondFactorMessage(err: ApiError, authenticator = false): string | null {
  switch (err.title) {
    case PROBLEM_TITLES.secondFactorRequired: return i18n.t("auth:secondFactorRequired");
    case PROBLEM_TITLES.secondFactorIncorrect: return incorrectCodeMessage(authenticator);
    case PROBLEM_TITLES.secondFactorKeyUnavailable: return i18n.t("auth:secondFactorKeyUnavailable");
    case PROBLEM_TITLES.secondFactorThrottled: return throttled(err.retryAfterSeconds);
    case PROBLEM_TITLES.stepUpRetry: return i18n.t("auth:stepUpRetry");
    case PROBLEM_TITLES.passkeyRefused: return i18n.t("errors:Auth.PasskeyRefused");
    case PROBLEM_TITLES.passkeysOff: return i18n.t("errors:Passkeys.Off");
    default: return null;
  }
}

// The daily budget reopens up to 24 hours later, so the wait is rounded up to
// whole minutes, and to whole hours from two hours on.
function throttled(seconds: number | null): string {
  if (seconds === null) return i18n.t("auth:secondFactorThrottled");
  const minutes = Math.ceil(seconds / 60);
  return minutes < 120
    ? i18n.t("auth:secondFactorThrottledMinutes", { count: minutes })
    : i18n.t("auth:secondFactorThrottledHours", { count: Math.ceil(minutes / 60) });
}
