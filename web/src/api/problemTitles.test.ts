import { expect, it } from "vitest";
import { ApiError, isProblem, PROBLEM_TITLES } from "./client";

it("matches the problem title and, when supplied, the HTTP status", () => {
  const err = new ApiError(409, "Auth.EnrolmentExpired", "");
  const title = PROBLEM_TITLES.enrolmentExpired;
  expect(isProblem(err, title)).toBe(true);
  expect(isProblem(err, title, 409)).toBe(true);
  expect(isProblem(err, title, 400)).toBe(false);
  expect(isProblem(err, PROBLEM_TITLES.accountDisabled)).toBe(false);
  expect(isProblem({ title, status: 409 }, title)).toBe(false);
});
