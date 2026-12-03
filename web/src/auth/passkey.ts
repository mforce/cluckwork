import type { PasskeyAnswer, PasskeyCeremony } from "../api/client";
import { startStepUpPasskey } from "../api/cluckwork";
import i18n from "../i18n";

// #1284/#1285 — the browser half of a passkey: the one module that calls
// navigator.credentials. Options arrive as JSON and credentials go back as
// JSON, so the JSON helpers are the whole of the support this needs.
export const passkeysSupported = () =>
  typeof window.PublicKeyCredential?.parseRequestOptionsFromJSON === "function"
  && typeof window.PublicKeyCredential.parseCreationOptionsFromJSON === "function";

// WebAuthn refuses an IP address as the relying party, and the server runs
// no ceremony for one (record 1282 decision 5), so such a host offers none.
export const webAuthnHost = (host: string) => !/^\d{1,3}(\.\d{1,3}){3}$/.test(host) && !host.startsWith("[");

// #1285/#1443 — why no passkey can run here, if none can (record 1282 decision
// 5). The address comes first: no other browser helps at an IP address, and a
// plain http one is not a secure context, so it has no WebAuthn at all.
export type PasskeyBlockReason = "ipHost" | "browser" | "off";

export function passkeyBlockReason(passkeysOff: boolean, host = window.location.hostname ?? ""): PasskeyBlockReason | null {
  if (!webAuthnHost(host)) return "ipHost";
  if (!passkeysSupported()) return "browser";
  return passkeysOff ? "off" : null;
}

// The browser or the authenticator failed, as opposed to the user cancelling.
// Sign-in uses passkeyBrowserFailed; step-up and change-password use
// passkeyStepUpBrowserFailed so signed-in users are never told to sign in.
export class PasskeyBrowserError extends Error {
  constructor(cause: unknown, messageKey: "passkeyBrowserFailed" | "passkeyStepUpBrowserFailed" = "passkeyBrowserFailed") {
    super(i18n.t(`auth:${messageKey}`), { cause });
  }
}

// The user cancelled or timed out the browser's passkey prompt during step-up
// or change-password.
export class PasskeyCancelledError extends Error {
  constructor() {
    super(i18n.t("auth:passkeyStepUpCancelled"));
  }
}

const isDomError = (err: unknown, ...names: string[]) => err instanceof DOMException && names.includes(err.name);

// Null when the user cancels or the request is aborted.
export async function getPasskey(
  { ceremony, options }: PasskeyCeremony,
  init: { signal?: AbortSignal; conditional?: boolean; browserErrorKey?: "passkeyBrowserFailed" | "passkeyStepUpBrowserFailed" } = {},
): Promise<PasskeyAnswer | null> {
  try {
    const credential = await navigator.credentials.get({
      publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(options),
      signal: init.signal,
      ...(init.conditional ? { mediation: "conditional" as const } : {}),
    }) as PublicKeyCredential | null;
    return credential && { ceremony, credential: credential.toJSON() as AuthenticationResponseJSON };
  } catch (err) {
    if (isDomError(err, "NotAllowedError", "AbortError")) return null;
    throw new PasskeyBrowserError(err, init.browserErrorKey);
  }
}

// #1443 — the one production entry point for a StepUp passkey assertion,
// shared by step-up dialogs, /connect, and change-password. Returns null when
// cancelled by the user or aborted by the caller's signal.
export async function assertStepUpPasskey(signal?: AbortSignal): Promise<PasskeyAnswer | null> {
  let ceremony: PasskeyCeremony;
  try {
    ceremony = await startStepUpPasskey(signal);
  } catch (err) {
    if (signal?.aborted || isDomError(err, "AbortError")) return null;
    throw err;
  }
  if (signal?.aborted) return null;
  return getPasskey(ceremony, { signal, browserErrorKey: "passkeyStepUpBrowserFailed" });
}

// Null when the user cancels or the request is aborted. Other errors are
// rethrown as the browser gave them, because registration names
// InvalidStateError (a passkey already on this device) apart.
export async function createPasskey(
  options: PublicKeyCredentialCreationOptionsJSON,
  signal?: AbortSignal,
): Promise<RegistrationResponseJSON | null> {
  try {
    const credential = await navigator.credentials.create({
      publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(options),
      ...(signal ? { signal } : {}),
    }) as PublicKeyCredential | null;
    return credential && credential.toJSON() as RegistrationResponseJSON;
  } catch (err) {
    if (isDomError(err, "NotAllowedError", "AbortError")) return null;
    throw err;
  }
}
