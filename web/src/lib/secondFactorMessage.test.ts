import { describe, expect, it } from "vitest";
import { freshCode } from "../test/codes";
import { ApiError } from "../api/errors";
import i18n from "../i18n";
import { isAuthenticatorCode, secondFactorMessage } from "./secondFactorMessage";

describe("secondFactorMessage with an authenticator code sent", () => {
  const withAuthenticator = (status: number, title: string) =>
    secondFactorMessage(new ApiError(status, title, "server text"), true);

  const code = freshCode();
  it.each([
    [`${code.slice(0, 3)} ${code.slice(3)}`, true],
    [code + "0", false],
    ["", false],
    [crypto.randomUUID(), false],
  ] as const)("classifies the submitted code %s", (typed, expected) => {
    expect(isAuthenticatorCode(typed)).toBe(expected);
  });

  it("adds the clock hint to a wrong code", () => {
    expect(withAuthenticator(400, "Auth.SecondFactorIncorrect"))
      .toBe(`${i18n.t("auth:secondFactorIncorrect")} ${i18n.t("auth:secondFactorClockHint")}`);
  });

  it.each([
    [400, "Auth.SecondFactorRequired", "auth:secondFactorRequired"],
    [400, "Auth.SecondFactorKeyUnavailable", "auth:secondFactorKeyUnavailable"],
    [400, "Auth.PasskeyRefused", "errors:Auth.PasskeyRefused"],
    [404, "Passkeys.Off", "errors:Passkeys.Off"],
    [429, "Auth.SecondFactorThrottled", "auth:secondFactorThrottled"],
    [503, "Auth.StepUpRetry", "auth:stepUpRetry"],
  ] as const)("answers %i %s with its own text and no hint", (status, title, key) => {
    expect(withAuthenticator(status, title)).toBe(i18n.t(key));
  });

  it.each([
    [400, "Auth.PasskeyRefused", "errors:Auth.PasskeyRefused"],
    [404, "Passkeys.Off", "errors:Passkeys.Off"],
  ] as const)("answers %i %s without an authenticator code too", (status, title, key) => {
    expect(secondFactorMessage(new ApiError(status, title, "server text"))).toBe(i18n.t(key));
  });

  it("leaves a wrong password to its surface", () => {
    expect(withAuthenticator(400, "Users.CurrentPasswordIncorrect")).toBeNull();
  });
});
