/**
 * Tests for `newFindingId`: `f-<citekey>-<suffix>` ids, collision-checked.
 */
import { describe, expect, it } from "vitest";
import { citekeyProblem, newFindingId } from "../src/findingId";

/**
 * A fake random source that yields the given values in turn, then repeats the last.
 *
 * @param values - Values in [0, 1).
 * @returns A Math.random stand-in.
 */
function seq(...values: number[]): () => number {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)]!;
}

describe("newFindingId", () => {
  it("has the form f-<citekey>-<4 lowercase base-36 characters> (row 7)", () => {
    expect(newFindingId("lee2025", new Set())).toMatch(/^f-lee2025-[0-9a-z]{4}$/);
  });

  it("builds the suffix from the random source", () => {
    // 0 → "0", just under 1 → "z".
    expect(newFindingId("a", new Set(), { random: seq(0, 0.999, 0, 0.999) })).toBe("f-a-0z0z");
  });

  it("uses the citekey exactly as written (row 9)", () => {
    expect(newFindingId("lee2025SparseAttention", new Set(), { random: seq(0) })).toBe(
      "f-lee2025SparseAttention-0000",
    );
  });

  it("draws again when the id is taken (row 8)", () => {
    const taken = new Set(["f-a-0000"]);
    expect(newFindingId("a", taken, { random: seq(0, 0, 0, 0, 0.999) })).toBe("f-a-zzzz");
  });

  it("accepts a predicate for taken ids", () => {
    expect(newFindingId("a", (id) => id === "f-a-0000", { random: seq(0, 0, 0, 0, 0.999) })).toBe(
      "f-a-zzzz",
    );
  });

  it("throws after 20 collisions in a row", () => {
    expect(() => newFindingId("a", () => true)).toThrow(/20/);
  });

  it.each(["", "  ", "lee 2025", "lee}2025", "lee{2025", "lee\t2025"])(
    "refuses citekey %j, which would not make a valid FAN label (row 9)",
    (citekey) => {
      expect(() => newFindingId(citekey, new Set())).toThrow(/citekey/i);
    },
  );
});

describe("citekeyProblem", () => {
  it.each(["lee2025", "lee2025SparseAttention", "eval-recall-64k"])("accepts %j", (citekey) => {
    expect(citekeyProblem(citekey)).toBeNull();
  });

  it.each(["", "lee 2025", "lee{2025", "lee}2025"])("explains what is wrong with %j", (citekey) => {
    expect(citekeyProblem(citekey)).toMatch(/citekey/i);
  });
});
