/**
 * Tests for `tokens`: the styled ranges that drive editor highlighting and the reading view.
 */
import { describe, expect, it } from "vitest";
import { parse } from "../src/parser";
import { tokens, type Token } from "../src/tokens";

/**
 * Show each token as `kind:text` so expectations read like the FAN they describe.
 *
 * @param text - FAN text.
 * @returns One string per token, in order.
 */
function shown(text: string): string[] {
  return tokens(parse(text)).map((t: Token) => `${t.kind}:${text.slice(t.from, t.to)}`);
}

describe("tokens", () => {
  it("styles each heading chunk as one keyphrase token, tagged with its kind", () => {
    const text = "Believing\n  A {C1}\nis justified by these premises\n  B\nwith these bindings\n";
    const found = tokens(parse(text)).filter((t) => t.kind === "keyphrase");
    expect(found.map((t) => [text.slice(t.from, t.to), t.keyphrase])).toEqual([
      ["Believing", "believing"],
      ["is justified by these premises", "implicit-reasoning"],
      ["with these bindings", "with"],
    ]);
  });

  it("tags `unless` so defeater blocks can be styled apart", () => {
    const text = "believing\n  A\nis justified by these premises\n  B\nunless\n  C {D1}\n";
    const unless = tokens(parse(text)).find((t) => t.keyphrase === "unless");
    expect(unless && text.slice(unless.from, unless.to)).toBe("unless");
  });

  it("separates labels, finding labels and references", () => {
    const text =
      "believing\n  {P1}\nis justified by these premises\n  Lee observe a drop {f-lee2025-k3x9}\n  Ortiz agrees {O1}\n";
    expect(shown(text).filter((s) => !s.startsWith("keyphrase"))).toEqual([
      "ref:{P1}",
      "finding-label:{f-lee2025-k3x9}",
      "label:{O1}",
    ]);
  });

  it("honours a caller-supplied finding-label test", () => {
    const text = "believing\n  A {src:1}\nis justified by these premises\n  B {P1}\n";
    const kinds = tokens(parse(text), { isFindingLabel: (l) => l.startsWith("src:") })
      .filter((t) => t.kind !== "keyphrase")
      .map((t) => t.kind);
    expect(kinds).toEqual(["finding-label", "label"]);
  });

  it("marks `<term>` and `/term/` as bound terms", () => {
    const text = "believing\n  Sam is <eligible> and /old/\nis justified by these premises\n  B\n";
    expect(shown(text).filter((s) => s.startsWith("term"))).toEqual([
      "term:<eligible>",
      "term:/old/",
    ]);
  });

  it("marks comments but leaves percentages in chunk text", () => {
    const text =
      "% addresses {D2}\nbelieving\n  A >40% drop % note\nis justified by these premises\n  B\n";
    expect(shown(text).filter((s) => s.startsWith("comment"))).toEqual([
      "comment:% addresses {D2}",
      "comment:% note",
    ]);
  });

  it("keeps a comment after a label separate from the label", () => {
    const text =
      "believing\n  A\nis justified by these premises\n  B\nunless\n  C {D2} % see the child\n";
    expect(shown(text).filter((s) => !s.startsWith("keyphrase"))).toEqual([
      "label:{D2}",
      "comment:% see the child",
    ]);
  });

  it("keeps offsets right after a continuation line", () => {
    const text =
      "believing\n  A long \\\n  conclusion about <x> {C1}\nis justified by these premises\n  B\n";
    expect(shown(text).filter((s) => !s.startsWith("keyphrase"))).toEqual([
      "term:<x>",
      "label:{C1}",
    ]);
  });

  it("returns tokens sorted by position, without overlaps", () => {
    const text =
      "with these bindings\n  <x> : y % why\nbelieving\n  <x> holds {C1}\nis justified by these premises\n  B {f-a-1}\n";
    const found = tokens(parse(text));
    for (let i = 1; i < found.length; i++) {
      expect(found[i]!.from).toBeGreaterThanOrEqual(found[i - 1]!.to);
    }
  });

  it("adds no token for an empty label", () => {
    const text = "believing\n  A {}\nis justified by these premises\n  B\n";
    expect(shown(text).filter((s) => !s.startsWith("keyphrase"))).toEqual([]);
  });
});
