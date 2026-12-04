import { CREDENTIALS_SUPERSEDED } from "./errors";

export { isProblem } from "./errors";

export const PROBLEM_TITLES = {
  accountDisabled: "Auth.AccountDisabled",
  connectedAppsOff: "Auth.ConnectedAppsOff",
  credentialsSuperseded: CREDENTIALS_SUPERSEDED,
  enrolmentCodeIncorrect: "Auth.EnrolmentCodeIncorrect",
  enrolmentExpired: "Auth.EnrolmentExpired",
  farmSelectionRequired: "Auth.FarmSelectionRequired",
  farmSuspended: "Auth.FarmSuspended",
  lastFactor: "Auth.LastFactor",
  noOwnerProvisioned: "Auth.NoOwnerProvisioned",
  ownerCannotTurnOffTwoFactor: "Auth.OwnerCannotTurnOffTwoFactor",
  passkeyRefused: "Auth.PasskeyRefused",
  secondFactorIncorrect: "Auth.SecondFactorIncorrect",
  secondFactorKeyUnavailable: "Auth.SecondFactorKeyUnavailable",
  secondFactorRequired: "Auth.SecondFactorRequired",
  secondFactorThrottled: "Auth.SecondFactorThrottled",
  sessionChanged: "Auth.SessionChanged",
  stepUpRetry: "Auth.StepUpRetry",
  twoFactorEnrolmentRequired: "Auth.TwoFactorEnrolmentRequired",
  twoFactorNotEnabled: "Auth.TwoFactorNotEnabled",
  unknownFarmCode: "Auth.UnknownFarmCode",
} as const;
