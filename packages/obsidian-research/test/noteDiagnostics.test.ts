/**
 * Tests for `checkNote`: every `fan` block in a note, validated and mapped to note positions.
 */
import { describe, expect, it } from "vitest";
import { checkNote } from "../src/fan/noteDiagnostics";

/** One valid atomic argument. */
const ONE = "believing\n  A\nis justified by these premises\n  B\n";

/**
 * Wrap FAN text in a fence.
 *
 * @param fan - FAN text ending in a newline.
 * @returns The fenced block.
 */
const fence = (fan: string): string => "```fan\n" + fan + "```\n";

describe("checkNote", () => {
  it("maps diagnostics to note offsets", () => {
    const fan =
      "believing\n  Sam is <x>\nis justified by these premises\n  x holds\nwith\n  <x> : y\n";
    const md = "# Note\n\nIntro.\n\n" + fence(fan);
    const [d] = checkNote(md, { isArgumentNote: false }).diagnostics;
    expect(d?.code).toBe("FAN-5");
    expect(md.slice(d!.from, d!.to)).toBe("x");
    expect(d!.from).toBe(md.indexOf("x holds"));
  });

  it("parses each fence on its own", () => {
    const md =
      fence("believing\n  A {P1}\nis justified by these premises\n  B\n") +
      "\n" +
      fence("believing\n  C {P1}\nis justified by these premises\n  D\n");
    const check = checkNote(md, { isArgumentNote: false });
    expect(check.blocks).toHaveLength(2);
    expect(check.diagnostics).toEqual([]);
  });

  it("keeps the severity", () => {
    const md =
      fence("believing\n") + fence("believing\n  <x> y\nis justified by these premises\n  B\n");
    const severities = checkNote(md, { isArgumentNote: false }).diagnostics.map((d) => d.severity);
    expect(severities).toContain("error");
    expect(severities).toContain("warning");
  });

  it("warns on the second argument of an argument note, even in another block", () => {
    const md = "---\ntype: argument\n---\n" + fence(ONE) + "\n" + fence(ONE);
    const atomic = checkNote(md, { isArgumentNote: true }).diagnostics.filter(
      (d) => d.code === "FAN-atomic",
    );
    expect(atomic).toHaveLength(1);
    expect(atomic[0]!.from).toBe(md.lastIndexOf("believing"));
    expect(atomic[0]).toMatchObject({ severity: "warning", rule: "One argument per note" });
  });

  it("never raises FAN-atomic outside argument notes", () => {
    const md = fence(ONE + ONE);
    expect(checkNote(md, { isArgumentNote: false }).diagnostics).toEqual([]);
    expect(checkNote(md, { isArgumentNote: true }).diagnostics).toHaveLength(1);
  });

  it("has nothing to say about a note without fan blocks", () => {
    const check = checkNote("# Note\n\n```js\nbelieving\n```\n", { isArgumentNote: true });
    expect(check).toEqual({ blocks: [], diagnostics: [], argumentCount: 0 });
  });

  it("counts arguments across blocks", () => {
    expect(checkNote(fence(ONE) + fence(ONE + ONE), { isArgumentNote: false }).argumentCount).toBe(
      3,
    );
  });

  it("gives each diagnostic a 1-based note line and a rule label, sorted by position", () => {
    const md =
      "# Note\n" +
      fence("believing\n  A {}\nis justified by these premises\n  x\nwith\n  <x> : y\n") +
      fence("believing\n");
    const shown = checkNote(md, { isArgumentNote: false }).diagnostics.map((d) => [
      d.line,
      d.code,
      d.rule,
    ]);
    expect(shown).toEqual([
      [4, "FAN-7", "Rule 7"],
      [6, "FAN-5", "Rule 5"],
      [11, "FAN-4a", "Rule 4.a"],
      [11, "FAN-6", "Rule 6"],
    ]);
  });

  it("carries the wrap fix in note offsets", () => {
    const md =
      "Intro\n" +
      fence("believing\n  <x> holds\nis justified by these premises\n  x holds\nwith\n  <x> : y\n");
    const [d] = checkNote(md, { isArgumentNote: false }).diagnostics;
    expect(d?.fix).toEqual({
      from: md.indexOf("x holds\nwith"),
      to: md.indexOf("x holds\nwith") + 1,
      insert: "<x>",
    });
  });
});
