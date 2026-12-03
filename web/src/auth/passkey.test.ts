import { afterEach, describe, it, expect, vi } from "vitest";
import { assertStepUpPasskey, createPasskey, PasskeyBrowserError, passkeyBlockReason, webAuthnHost } from "./passkey";
import { startStepUpPasskey } from "../api/cluckwork";
import i18n from "../i18n";
import { stubPublicKeyCredential } from "../test/passkeys";

vi.mock("../api/cluckwork", () => ({
  startStepUpPasskey: vi.fn(),
}));

const mockStartStepUpPasskey = vi.mocked(startStepUpPasskey);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

// #1285 — WebAuthn refuses an IP address as the relying party.
describe("webAuthnHost", () => {
  it.each(["127.0.0.1", "10.0.0.1", "[::1]", "[fe80::1]"])("refuses the IP address %s", (host) => {
    expect(webAuthnHost(host)).toBe(false);
  });

  it.each(["localhost", "farm.example.test", "1farm.example", "10.0.0.1.nip.io"])("accepts the host name %s", (host) => {
    expect(webAuthnHost(host)).toBe(true);
  });
});

describe("passkeyBlockReason", () => {
  it("reports ipHost ahead of browser and off", () => {
    stubPublicKeyCredential(false);
    expect(passkeyBlockReason(true, "127.0.0.1")).toBe("ipHost");
  });

  it("reports browser ahead of off on a valid hostname", () => {
    stubPublicKeyCredential(false);
    expect(passkeyBlockReason(true, "farm.example.test")).toBe("browser");
  });

  it("reports off when supported on a valid hostname and passkeys are off", () => {
    stubPublicKeyCredential(true);
    expect(passkeyBlockReason(true, "farm.example.test")).toBe("off");
  });

  it("returns null when hostname, browser and server allow passkeys", () => {
    stubPublicKeyCredential(true);
    expect(passkeyBlockReason(false, "farm.example.test")).toBeNull();
  });

  it("does not throw when window.location has no hostname", () => {
    stubPublicKeyCredential(true);
    vi.stubGlobal("location", { reload: vi.fn() });
    expect(passkeyBlockReason(false)).toBeNull();
  });
});

describe("assertStepUpPasskey", () => {
  it("fetches step-up options with the signal and returns the ceremony and JSON credential", async () => {
    const ceremony = crypto.randomUUID();
    const rawOptions = { challenge: crypto.randomUUID() } as unknown as PublicKeyCredentialRequestOptionsJSON;
    const credJson = { id: crypto.randomUUID(), rawId: crypto.randomUUID(), type: "public-key" };
    mockStartStepUpPasskey.mockResolvedValueOnce({ ceremony, options: rawOptions });
    const parse = vi.fn((o: unknown) => ({ parsed: o }));
    const get = vi.fn().mockResolvedValueOnce({ toJSON: () => credJson });
    stubPublicKeyCredential(true, parse);
    Object.defineProperty(navigator, "credentials", { value: { get }, configurable: true });
    const controller = new AbortController();

    await expect(assertStepUpPasskey(controller.signal)).resolves.toEqual({ ceremony, credential: credJson });

    expect(mockStartStepUpPasskey).toHaveBeenCalledWith(controller.signal);
    expect(get).toHaveBeenCalledWith({ publicKey: { parsed: rawOptions }, signal: controller.signal });
  });

  it("returns null without opening the browser prompt when aborted during the options fetch", async () => {
    const controller = new AbortController();
    mockStartStepUpPasskey.mockImplementationOnce(async () => {
      controller.abort();
      throw new DOMException("aborted", "AbortError");
    });
    const get = vi.fn();
    Object.defineProperty(navigator, "credentials", { value: { get }, configurable: true });

    await expect(assertStepUpPasskey(controller.signal)).resolves.toBeNull();
    expect(get).not.toHaveBeenCalled();
  });

  it("rethrows non-abort errors from startStepUpPasskey without opening the browser prompt", async () => {
    const failure = new Error("Passkeys.Off");
    mockStartStepUpPasskey.mockRejectedValueOnce(failure);
    const get = vi.fn();
    Object.defineProperty(navigator, "credentials", { value: { get }, configurable: true });

    await expect(assertStepUpPasskey(new AbortController().signal)).rejects.toBe(failure);
    expect(get).not.toHaveBeenCalled();
  });

  it("returns null without opening the browser prompt when aborted before options settle", async () => {
    const controller = new AbortController();
    mockStartStepUpPasskey.mockImplementationOnce(async () => {
      controller.abort();
      return { ceremony: crypto.randomUUID(), options: {} as PublicKeyCredentialRequestOptionsJSON };
    });
    const get = vi.fn();
    Object.defineProperty(navigator, "credentials", { value: { get }, configurable: true });

    await expect(assertStepUpPasskey(controller.signal)).resolves.toBeNull();
    expect(get).not.toHaveBeenCalled();
  });

  it("throws PasskeyBrowserError with the step-up message (not sign-in wording) on browser failure", async () => {
    stubPublicKeyCredential(true, vi.fn((o: unknown) => o));
    mockStartStepUpPasskey.mockResolvedValueOnce({ ceremony: "c1", options: {} as PublicKeyCredentialRequestOptionsJSON });
    Object.defineProperty(navigator, "credentials", {
      value: { get: vi.fn().mockRejectedValueOnce(new DOMException("boom", "UnknownError")) },
      configurable: true,
    });

    let thrown: unknown;
    try {
      await assertStepUpPasskey();
    } catch (err) {
      thrown = err;
    }
    expect(thrown).toBeInstanceOf(PasskeyBrowserError);
    expect((thrown as Error).message).toBe(i18n.t("auth:passkeyStepUpBrowserFailed"));
    expect((thrown as Error).message).not.toMatch(/sign in/i);
  });
});

describe("createPasskey", () => {
  it("forwards an AbortSignal to navigator.credentials.create and returns null on AbortError", async () => {
    const parse = vi.fn((o: unknown) => ({ parsed: o }));
    const create = vi.fn().mockRejectedValueOnce(new DOMException("aborted", "AbortError"));
    stubPublicKeyCredential(true, parse);
    Object.defineProperty(navigator, "credentials", { value: { create }, configurable: true });
    const controller = new AbortController();
    const rawOptions = { challenge: crypto.randomUUID() } as unknown as PublicKeyCredentialCreationOptionsJSON;

    await expect(createPasskey(rawOptions, controller.signal)).resolves.toBeNull();
    expect(create).toHaveBeenCalledWith({ publicKey: { parsed: rawOptions }, signal: controller.signal });
  });
});
