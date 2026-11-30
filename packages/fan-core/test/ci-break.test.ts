/**
 * Deliberately failing test, to check the coverage workflow on a failing run. Reverted next.
 */
import { expect, it } from "vitest";

it("fails on purpose", () => {
  expect(1).toBe(2);
});
