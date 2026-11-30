/**
 * Tests for the parser: blocks, arguments and their derived fields (Rules 4 and 6).
 */
import { describe, expect, it } from "vitest";
import { parse } from "../src/parser";

const SAM = `% Example 32, plus a comment
Believing
    Sam is <eligible> to run for President of the United States{C}
is justified by applying
    The requirements for Presidential eligibility in the <Constitution>
to these premises
    Sam is 57 years old{P1}
    Sam was born in the Commonwealth of Virginia
with these bindings
    <eligible> : regarded as fulfilling the necessary criteria or qualifications
    <constitution> :  see https://constitutioncenter.org/interactive-constitution
unless
    Sam has been twice elected to the office of President of the USA{D1}
`;

describe("parse", () => {
  it("reads a complete explicit argument", () => {
    const doc = parse(SAM);
    expect(doc.arguments).toHaveLength(1);
    const arg = doc.arguments[0]!;
    expect(arg.conclusion).toMatchObject({
      text: "Sam is <eligible> to run for President of the United States",
      label: "C",
      terms: ["eligible"],
    });
    expect(arg.reasoning).toMatchObject({
      kind: "explicit",
      strength: "justified",
      text: { text: "The requirements for Presidential eligibility in the <Constitution>" },
    });
    expect(arg.premises.map((p) => p.label)).toEqual(["P1", undefined]);
    expect(arg.bindings).toMatchObject([
      {
        term: "eligible",
        value: "regarded as fulfilling the necessary criteria or qualifications",
      },
      {
        term: "constitution",
        value: "see https://constitutioncenter.org/interactive-constitution",
      },
    ]);
    expect(arg.defeaters.map((d) => d.label)).toEqual(["D1"]);
    expect(arg.blocks.map((b) => b.heading?.kind)).toEqual([
      "believing",
      "explicit-reasoning",
      "premises",
      "with",
      "unless",
    ]);
    expect(doc.diagnostics).toEqual([]);
  });

  it("gives the argument the comment lines directly above its believing", () => {
    const doc = parse(SAM);
    expect(doc.arguments[0]?.comments.map((c) => c.text)).toEqual([" Example 32, plus a comment"]);
  });

  it("reads implicit reasoning, whose chunks are the premises", () => {
    const doc = parse(
      "Believing\n  Socrates is mortal.\nis required by these premises\n  All humans are mortal.\n  Socrates is a human.",
    );
    const arg = doc.arguments[0]!;
    expect(arg.reasoning).toEqual({ kind: "implicit", strength: "required" });
    expect(arg.premises.map((p) => p.text)).toEqual([
      "All humans are mortal.",
      "Socrates is a human.",
    ]);
  });

  it("splits a binding at its first colon only", () => {
    const doc = parse(
      "with these bindings\n  <politics> : see https://ahdictionary.com/word/search.html?q=politics",
    );
    expect(doc.leadingBindings).toMatchObject([
      { term: "politics", value: "see https://ahdictionary.com/word/search.html?q=politics" },
    ]);
  });

  it("reads several arguments and leading bindings (Rule 6)", () => {
    const doc = parse(`with these bindings
  <safe enough> : at least as safe as Jon’s dad
Believing
  Tim is a <safe enough> driver{TimTakeJon}
is justified by these premises
  Tim has satisfied all legal requirements for driving{TimLegal}
% a comment between arguments
Believing
  {TimLegal}
is justified by these premises
  Tim has a driver’s license
`);
    expect(doc.leadingBindings.map((b) => b.term)).toEqual(["safe enough"]);
    expect(doc.arguments).toHaveLength(2);
    expect(doc.arguments[1]?.conclusion).toMatchObject({ ref: "TimLegal", text: "{TimLegal}" });
    expect(doc.arguments[1]?.comments.map((c) => c.text)).toEqual([" a comment between arguments"]);
    expect(doc.arguments[0]?.comments).toEqual([]);
  });

  it("keeps chunks before any keyphrase in a block without a heading", () => {
    const doc = parse("I believe Sam is eligible");
    expect(doc.blocks).toMatchObject([{ chunks: [{ text: "I believe Sam is eligible" }] }]);
    expect(doc.blocks[0]?.heading).toBeUndefined();
    expect(doc.arguments).toEqual([]);
  });

  it("closes a block at end", () => {
    const doc = parse("Believing\n  A\nis justified by these premises\n  B\nend\n");
    expect(doc.arguments[0]?.premises.map((p) => p.text)).toEqual(["B"]);
    expect(doc.arguments[0]?.blocks.at(-1)?.heading?.kind).toBe("end");
  });

  it("gives blocks and arguments spans over their text", () => {
    const text = "Believing\n  A\nis justified by these premises\n  B\n";
    const arg = parse(text).arguments[0]!;
    expect(arg.span).toEqual({ start: 0, end: text.length - 1 });
    expect(arg.blocks[1]?.span).toEqual({ start: 14, end: text.length - 1 });
  });

  it("parses an empty document", () => {
    expect(parse("")).toMatchObject({ blocks: [], arguments: [], diagnostics: [] });
  });
});
