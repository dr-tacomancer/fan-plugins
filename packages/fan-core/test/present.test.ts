/**
 * Tests for the presentation helpers: the reading-view render model, the validation summary,
 * the "wrap in angle brackets" fix and the one-argument-per-note check.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Diagnostic } from "../src/ast";
import { checkAtomic } from "../src/atomic";
import { wrapTermFix, type TextEdit } from "../src/fixes";
import { parse } from "../src/parser";
import { renderLines } from "../src/render";
import { hasErrors, summarize } from "../src/summary";

/** Every fixture file's text, valid or not. */
const FIXTURES = ["valid", "semantic", "invalid"].flatMap((folder) =>
  readdirSync(join(import.meta.dirname, "fixtures", folder))
    .filter((f) => f.endsWith(".fan"))
    .map((f) => readFileSync(join(import.meta.dirname, "fixtures", folder, f), "utf8")),
);

/**
 * Apply one edit to a text.
 *
 * @param text - The original text.
 * @param edit - The edit.
 * @returns The edited text.
 */
function apply(text: string, edit: TextEdit): string {
  return text.slice(0, edit.from) + edit.insert + text.slice(edit.to);
}

describe("renderLines", () => {
  it("is lossless: joining the segments gives back the source, for every fixture", () => {
    for (const text of [...FIXTURES, "a\r\nb\\\n  c <x>\n"]) {
      const lines = renderLines(parse(text));
      expect(lines.map((l) => l.segments.map((s) => s.text).join("")).join("\n")).toBe(text);
    }
  });

  it("gives labels, terms and keyphrases their own segments", () => {
    const lines = renderLines(parse("Believing\n  Sam is <eligible> {C1}\n"));
    expect(lines[0]?.segments).toEqual([
      { text: "Believing", kind: "keyphrase", keyphrase: "believing" },
    ]);
    expect(lines[1]?.segments).toEqual([
      { text: "  Sam is " },
      { text: "<eligible>", kind: "term" },
      { text: " " },
      { text: "{C1}", kind: "label" },
    ]);
  });

  it("splits a token that spans a line break into one segment per line", () => {
    const lines = renderLines(parse("believing\n  A <long \\\n  term> {C1}\n"));
    expect(lines[1]?.segments.at(-1)).toEqual({ text: "<long \\", kind: "term" });
    expect(lines[2]?.segments[0]).toEqual({ text: "  term>", kind: "term" });
  });

  it("renders invalid text verbatim without throwing", () => {
    const text = "is justified by applying\n  {}\nunless\nbelieving\n";
    const lines = renderLines(parse(text));
    expect(lines.map((l) => l.segments.map((s) => s.text).join(""))).toEqual(text.split("\n"));
  });
});

describe("summarize", () => {
  /**
   * A diagnostic with only the fields the summary reads.
   *
   * @param severity - Its severity.
   * @returns The diagnostic.
   */
  const d = (severity: Diagnostic["severity"]): Diagnostic => ({
    code: "FAN-5",
    severity,
    message: "",
    span: { start: 0, end: 0 },
  });

  it("reads like the mockup when there are no errors", () => {
    expect(summarize([d("warning")], 3)).toBe("FAN 2023 · syntax valid · 1 warning · 3 arguments");
  });

  it("drops 'syntax valid' when there are errors, and counts each severity", () => {
    expect(summarize([d("error"), d("error"), d("warning"), d("warning"), d("hint")], 1)).toBe(
      "FAN 2023 · 2 errors · 2 warnings · 1 hint · 1 argument",
    );
  });

  it("hasErrors is true only when some diagnostic is an error", () => {
    expect(hasErrors([d("warning"), d("hint")])).toBe(false);
    expect(hasErrors([d("hint"), d("error")])).toBe(true);
  });

  it("leaves out severities that have no diagnostics", () => {
    expect(summarize([], 0)).toBe("FAN 2023 · syntax valid · 0 arguments");
  });
});

describe("wrapTermFix", () => {
  const BASE =
    "Believing\n  Sam is <eligible>\nis justified by these premises\n  Sam is eligible\nwith\n  <eligible> : meets the criteria\n";

  it("wraps the unmarked occurrence, and the warning goes away", () => {
    const doc = parse(BASE);
    const [warning] = doc.diagnostics;
    const edit = wrapTermFix(doc, warning!);
    expect(edit).toBeDefined();
    const fixed = apply(BASE, edit!);
    expect(fixed).toContain("  Sam is <eligible>\nwith");
    expect(parse(fixed).diagnostics).toEqual([]);
  });

  it("keeps the author's casing inside the brackets", () => {
    const text = BASE.replace("Sam is eligible\n", "Sam is Eligible\n");
    const doc = parse(text);
    expect(wrapTermFix(doc, doc.diagnostics[0]!)?.insert).toBe("<Eligible>");
  });

  it("uses bindings made outside the text", () => {
    const text = "believing\n  {P1}\nis justified by these premises\n  Sam is old\n";
    const bindings = [{ term: "Sam", value: "the candidate" }];
    const doc = parse(text, { externalLabels: ["P1"], externalBindings: bindings });
    expect(wrapTermFix(doc, doc.diagnostics[0]!, bindings)?.insert).toBe("<Sam>");
  });

  it("offers nothing when the warning covers a whole joined chunk", () => {
    const text = BASE.replace("  Sam is eligible\n", "  Sam is \\\n  eligible\n");
    const doc = parse(text);
    const warning = doc.diagnostics.find((x) => x.code === "FAN-5");
    expect(warning).toBeDefined();
    expect(wrapTermFix(doc, warning!)).toBeUndefined();
  });

  it("offers nothing for a marked term that nothing binds", () => {
    const doc = parse("believing\n  <ghost> walks\nis justified by these premises\n  B\n");
    expect(doc.diagnostics[0]?.code).toBe("FAN-5");
    expect(wrapTermFix(doc, doc.diagnostics[0]!)).toBeUndefined();
  });

  it("offers nothing for other codes", () => {
    const doc = parse("believing\n");
    expect(doc.diagnostics.length).toBeGreaterThan(0);
    for (const x of doc.diagnostics) expect(wrapTermFix(doc, x)).toBeUndefined();
  });
});

describe("checkAtomic", () => {
  const ONE = "believing\n  A\nis justified by these premises\n  B\n";

  it("accepts a single argument", () => {
    expect(checkAtomic([parse(ONE)])).toEqual([[]]);
  });

  it("warns on each argument after the first, at its `believing`", () => {
    const text = ONE + ONE.replace("believing", "Believing") + ONE;
    const [warnings] = checkAtomic([parse(text)]);
    expect(
      warnings?.map((w) => [w.code, w.severity, text.slice(w.span.start, w.span.end)]),
    ).toEqual([
      ["FAN-atomic", "warning", "Believing"],
      ["FAN-atomic", "warning", "believing"],
    ]);
    expect(warnings?.[0]?.span.start).toBe(ONE.length);
  });

  it("counts arguments across several blocks of the same note", () => {
    const result = checkAtomic([parse(ONE), parse("% none\n"), parse(ONE)]);
    expect(result.map((r) => r.length)).toEqual([0, 0, 1]);
  });
});
