/**
 * Tests for `noteResearch`: which notes get research context when checked, and that the context
 * carries the inherited scope and the index's own checks (`docs/implementation-plan.md` §3.3).
 */
import { parse } from "fan-core";
import { ResearchIndex } from "research-core";
import { describe, expect, it } from "vitest";
import { noteResearch } from "../src/fan/noteResearch";

/**
 * An index holding a claim, a root argument with premise P1, and a child that supports P1.
 *
 * @returns The loaded index.
 */
function load(): ResearchIndex {
  const index = new ResearchIndex({ resolve: (link) => `${link.slice(2, -2)}.md` });
  index.load([
    { id: "Claim.md", basename: "Claim", properties: { type: "claim" } },
    {
      id: "Root.md",
      basename: "Root",
      properties: { type: "argument", claim: "[[Claim]]" },
      fan: "believing\n  Claim\nis justified by these premises\n  A {P1}\n",
    },
    {
      id: "Child.md",
      basename: "Child",
      properties: { type: "argument", parent: "[[Root]]", supports: "P1" },
      fan: "believing\n  {P1}\nis justified by these premises\n  B\n",
    },
  ]);
  return index;
}

describe("noteResearch", () => {
  it("gives an argument note the labels its parent chain defines", () => {
    const research = noteResearch(load(), "Child.md")!;
    expect(research.scope.labels).toContain("P1");
  });

  it("runs the index's checks for that note", () => {
    const index = load();
    const research = noteResearch(index, "Child.md")!;
    const doc = parse("believing\n  Something else\nis justified by these premises\n  B\n");
    expect(research.check(doc)).toEqual(index.checkArgument("Child.md", doc));
    expect(research.check(doc).length).toBeGreaterThan(0);
  });

  it("adds the index's bare-premise hints to its checks", () => {
    const index = load();
    const research = noteResearch(index, "Root.md")!;
    const doc = parse("believing\n  Claim\nis justified by these premises\n  A {P1}\n  C {P2}\n");
    expect(research.check(doc)).toEqual([
      ...index.checkArgument("Root.md", doc),
      ...index.premiseHints("Root.md", doc),
    ]);
    expect(research.check(doc).map((d) => d.develop?.premise)).toEqual(["P2"]);
  });

  it("gives nothing for a note that isn't an argument, or for no note", () => {
    const index = load();
    expect(noteResearch(index, "Claim.md")).toBeUndefined();
    expect(noteResearch(index, "Missing.md")).toBeUndefined();
    expect(noteResearch(index, undefined)).toBeUndefined();
  });
});
