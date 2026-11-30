/**
 * Focused validator tests: spans, messages and options that the TM fixtures don't cover.
 */
import { describe, expect, it } from "vitest";
import { parse } from "../src/parser";

/** A minimal valid argument with a labelled premise and a binding. */
const BASE = `Believing
    Sam is <eligible>
is justified by these premises
    Sam is 57 years old{P1}
with these bindings
    <eligible> : meets the criteria
`;

describe("validate", () => {
  it("points FAN-5 at the unmarked occurrence", () => {
    const text = BASE.replace("Sam is 57", "Sam is eligible and 57");
    const [d] = parse(text).diagnostics;
    expect(d).toMatchObject({ code: "FAN-5", severity: "warning" });
    expect(text.slice(d!.span.start, d!.span.end)).toBe("eligible");
  });

  it("does not treat a longer word as an unmarked bound term", () => {
    expect(parse(BASE.replace("Sam is 57", "Sam's eligibility at 57")).diagnostics).toEqual([]);
  });

  it("accepts references to external labels and terms bound outside the text", () => {
    const child = "Believing\n  {P2}\nis justified by these premises\n  <Sam> is old\n";
    expect(parse(child).diagnostics.map((d) => d.code)).toEqual(["FAN-ref", "FAN-5"]);
    expect(
      parse(child, {
        externalLabels: ["p2"],
        externalBindings: [{ term: "Sam", value: "the candidate" }],
      }).diagnostics,
    ).toEqual([]);
  });

  it("checks Rule E against external bindings", () => {
    const [d] = parse(BASE, {
      externalBindings: [{ term: "Eligible", value: "something else" }],
    }).diagnostics;
    expect(d).toMatchObject({ code: "FAN-E", severity: "error" });
  });

  it("treats a repeated value as the same binding, ignoring case and spacing", () => {
    const text = `${BASE}\nBelieving\n  A\nis justified by these premises\n  B\nwith\n  <ELIGIBLE> :  Meets the   criteria\n`;
    expect(parse(text).diagnostics).toEqual([]);
  });

  it("lets a finding label appear more than once, and skips unknown finding references", () => {
    const text = `Believing
  A
is justified by these premises
  Lee observe a >40% drop {f-lee2025-k3x9}
  Lee observe a >40% drop {f-lee2025-k3x9}
  {f-other-a1b2}
`;
    expect(parse(text).diagnostics).toEqual([]);
    expect(parse(text, { isFindingLabel: () => false }).diagnostics.map((d) => d.code)).toEqual([
      "FAN-ref",
      "FAN-ref",
    ]);
  });

  it("reports text after end", () => {
    const text = `${BASE}end\n  stray\n`;
    expect(parse(text).diagnostics).toMatchObject([
      { code: "FAN-6", message: expect.stringMatching(/end/) },
    ]);
  });

  it("reports a second defeater block", () => {
    const text = `${BASE}unless\n  X\nunless\n  Y\n`;
    expect(parse(text).diagnostics.map((d) => d.code)).toEqual(["FAN-6"]);
  });

  it("reports an empty conclusion and an empty binding block", () => {
    const text = "Believing\nis justified by these premises\n  A\nwith\n";
    expect(parse(text).diagnostics.map((d) => d.code)).toEqual(["FAN-4a", "FAN-4d"]);
  });

  it("says nothing about an empty or comment-only document", () => {
    expect(parse("").diagnostics).toEqual([]);
    expect(parse("% just a note\n").diagnostics).toEqual([]);
  });

  it("returns diagnostics in document order", () => {
    const starts = parse("is justified by applying\n  X\nBelieving\n  {nope}\n").diagnostics.map(
      (d) => d.span.start,
    );
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
  });
});
