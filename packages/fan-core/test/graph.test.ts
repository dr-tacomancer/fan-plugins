/**
 * Tests for the compound-argument graph: premise and defeater status, summaries, review items.
 */
import { describe, expect, it } from "vitest";
import { buildGraph } from "../src/graph";
import { parse } from "../src/parser";

/** TM Appendix C 6.2, shortened: one premise developed in the same text, one defeater. */
const TIM = `Believing
    Tim is a safe driver{TimSafe}
is justified by applying
    Several independent sources of support
to these premises
    Tim has satisfied all legal requirements for driving{TimLegal}
    Tim has not been in an accident{TimNoAcci}
    Tim found it in a paper {f-lee2025-k3x9}
unless
    Tim is distracted{D1}
    Tim's car is unsafe{D2}

Believing
    {TimLegal}
is required by these premises
    Tim has a driver’s license
unless
    The license is a fake{FakeLicense}

% addresses {D1}
Believing
    Tim has nothing on his mind
is justified by these premises
    Tim says so
`;

describe("buildGraph", () => {
  it("returns one tree per top-level argument", () => {
    const trees = buildGraph(parse(TIM));
    expect(trees).toHaveLength(1);
    expect(trees[0]?.argument.conclusion?.label).toBe("TimSafe");
  });

  it("marks premises developed by a sub-argument or a finding label, and the rest bare", () => {
    const [root] = buildGraph(parse(TIM));
    expect(root?.premises.map((p) => p.status)).toEqual(["developed", "bare", "developed"]);
    expect(root?.premises[0]?.children[0]?.argument.conclusion?.ref).toBe("TimLegal");
    expect(root?.premises[2]?.findingLabel).toBe("f-lee2025-k3x9");
  });

  it("marks defeaters addressed by a % addresses comment, and the rest open", () => {
    const [root] = buildGraph(parse(TIM));
    expect(root?.defeaters.map((d) => d.status)).toEqual(["addressed", "open"]);
    expect(root?.defeaters[0]?.counters[0]?.argument.conclusion?.text).toBe(
      "Tim has nothing on his mind",
    );
  });

  it("summarises bare premises and open defeaters across the whole tree", () => {
    const [root] = buildGraph(parse(TIM));
    expect(root?.summary).toEqual({ barePremises: 1, openDefeaters: 1, strength: "justified" });
    expect(root?.premises[0]?.children[0]?.summary).toEqual({
      barePremises: 1,
      openDefeaters: 1,
      strength: "required",
    });
    expect(root?.totals).toEqual({ barePremises: 3, openDefeaters: 2 });
  });

  it("takes children from other notes through a resolver", () => {
    const parent = parse(
      "Believing\n  A{C}\nis justified by these premises\n  B{P1}\n  C{P2}\nunless\n  D{D1}\n",
    );
    const develop = parse("Believing\n  {P1}\nis justified by these premises\n  E\n").arguments[0]!;
    const counter = parse("Believing\n  D does not hold\nis justified by these premises\n  F\n")
      .arguments[0]!;
    const [root] = buildGraph(parent, {
      resolveChildren: (arg) =>
        arg === parent.arguments[0]
          ? [
              { argument: develop, supports: "p1" },
              { argument: counter, addresses: "D1" },
            ]
          : [],
    });
    expect(root?.premises.map((p) => p.status)).toEqual(["developed", "bare"]);
    expect(root?.defeaters.map((d) => d.status)).toEqual(["addressed"]);
  });

  it("does not loop on a cycle of references", () => {
    const doc = parse(
      "Believing\n  {B}\nis justified by these premises\n  x{A}\nBelieving\n  {A}\nis justified by these premises\n  y{B}\n",
    );
    expect(() => buildGraph(doc)).not.toThrow();
  });
});

describe("review items (Rules A–D)", () => {
  it("lists the semantic rules that apply to an argument", () => {
    const [root] = buildGraph(parse(TIM));
    expect(root?.reviewItems.map((r) => r.rule)).toEqual(["A", "B", "C.a", "C.b"]);
  });

  it("adds Rule D for bindings and the counter-argument check for a counter", () => {
    const [root] = buildGraph(parse(TIM));
    const counter = root?.defeaters[0]?.counters[0];
    expect(counter?.reviewItems.map((r) => r.rule)).toEqual(["A", "B", "C.b", "counter"]);
    const withBindings = buildGraph(
      parse("Believing\n  <x> holds\nis justified by these premises\n  y\nwith\n  <x> : z\n"),
    )[0];
    expect(withBindings?.reviewItems.map((r) => r.rule)).toEqual(["A", "B", "C.b", "D"]);
  });

  it("points each item at the chunks to check", () => {
    const [root] = buildGraph(parse(TIM));
    const b = root?.reviewItems.find((r) => r.rule === "B");
    expect(b?.chunks.map((c) => c.text)).toEqual([
      "Tim has satisfied all legal requirements for driving",
      "Tim has not been in an accident",
      "Tim found it in a paper",
      "Tim is distracted",
      "Tim's car is unsafe",
    ]);
  });
});
