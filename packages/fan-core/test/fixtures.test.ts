/**
 * Runs every TM fixture in `test/fixtures/` through the parser and validator.
 *
 * @remarks
 * Each fixture starts with `%` comment lines: `% source:` names the TM example or exercise,
 * and `% expect:` lists the exact set of diagnostic codes it must produce (`none` for none).
 * `valid/` and `semantic/` fixtures must have no errors (warnings are allowed); `semantic/` holds
 * text the TM rejects only under the semantic Rules A–D, which are review items, not diagnostics.
 * `invalid/` fixtures must produce at least one diagnostic. See `test/fixtures/README.md`.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "../src/parser";

/** Directory holding the fixture folders. */
const ROOT = join(import.meta.dirname, "fixtures");

/** One fixture file. */
interface Fixture {
  /** The file name. */
  name: string;
  /** The FAN text. */
  text: string;
  /** The sorted diagnostic codes from its `% expect:` line. */
  expected: string[];
}

/**
 * Read the fixtures in one folder.
 *
 * @param folder - `valid`, `semantic` or `invalid`.
 * @returns Each fixture's file name, text and expected codes.
 */
function load(folder: string): Fixture[] {
  return readdirSync(join(ROOT, folder))
    .filter((f) => f.endsWith(".fan"))
    .sort()
    .map((name) => {
      const text = readFileSync(join(ROOT, folder, name), "utf8");
      const line = /^% expect:(.*)$/m.exec(text)?.[1]?.trim();
      if (line === undefined) throw new Error(`${folder}/${name} has no "% expect:" line`);
      const expected = line === "none" ? [] : line.split(",").map((c) => c.trim());
      return { name, text, expected: expected.sort() };
    });
}

/**
 * The sorted, de-duplicated diagnostic codes for a text.
 *
 * @param text - FAN text.
 * @returns The codes.
 */
function codes(text: string): string[] {
  return [...new Set(parse(text).diagnostics.map((d) => d.code))].sort();
}

describe.each(["valid", "semantic"])("%s fixtures", (folder) => {
  it.each(load(folder))("$name", ({ text, expected }) => {
    const doc = parse(text);
    expect(doc.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(doc.arguments.length).toBeGreaterThan(0);
    expect(codes(text)).toEqual(expected);
  });
});

describe("invalid fixtures", () => {
  it.each(load("invalid"))("$name", ({ text, expected }) => {
    expect(expected.length).toBeGreaterThan(0);
    expect(codes(text)).toEqual(expected);
  });
});
