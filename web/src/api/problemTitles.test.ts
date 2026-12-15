import { expect, it } from "vitest";
import { ApiError, isProblem, isVersionConflict, PROBLEM_TITLES } from "./client";

it("matches the problem title and, when supplied, the HTTP status", () => {
  const err = new ApiError(409, "Auth.EnrolmentExpired", "");
  const title = PROBLEM_TITLES.enrolmentExpired;
  expect(isProblem(err, title)).toBe(true);
  expect(isProblem(err, title, 409)).toBe(true);
  expect(isProblem(err, title, 400)).toBe(false);
  expect(isProblem(err, PROBLEM_TITLES.accountDisabled)).toBe(false);
  expect(isProblem({ title, status: 409 }, title)).toBe(false);
});

it("matches 409 version-conflict titles for an entity or EF concurrency races", () => {
  expect(isVersionConflict(new ApiError(409, "Flock.VersionMismatch", ""), "Flock.VersionMismatch")).toBe(true);
  expect(isVersionConflict(new ApiError(409, "Concurrency conflict", ""), "Flock.VersionMismatch")).toBe(true);
  expect(isVersionConflict(new ApiError(400, "Flock.VersionMismatch", ""), "Flock.VersionMismatch")).toBe(false);
  expect(isVersionConflict(new ApiError(409, "Product.VersionMismatch", ""), "Flock.VersionMismatch")).toBe(false);
  expect(isVersionConflict(new Error("Concurrency conflict"), "Flock.VersionMismatch")).toBe(false);
});
