/**
 * Tests for `questionsForNote`: which research questions `Open evidence matrix` offers for the
 * active note, for question, claim, argument, source and unrelated notes.
 */
import { describe, expect, it } from "vitest";
import { questionsForNote } from "../src/matrix";
import { ResearchIndex, type NoteInput } from "../src/ResearchIndex";

/**
 * Make a note input whose id is `<name>.md`.
 *
 * @param name - The basename.
 * @param properties - Its properties.
 * @returns The note input.
 */
const n = (name: string, properties: Record<string, unknown>): NoteInput => ({
  id: `${name}.md`,
  basename: name,
  properties,
});

/**
 * A source note with one finding per evidence link.
 *
 * @param citekey - The citekey and basename.
 * @param claims - The claim names its evidence links point at, in order.
 * @returns The note input.
 */
function source(citekey: string, claims: string[]): NoteInput {
  return n(citekey, {
    type: "source",
    citekey,
    findings: claims.map((_, i) => ({ id: `f-${citekey}-${i + 1}`, text: `Finding ${i + 1}` })),
    evidence: claims.map((claim, i) => ({
      finding: `f-${citekey}-${i + 1}`,
      claim: `[[${claim}]]`,
      stance: "supports",
      weight: "moderate",
    })),
  });
}

/**
 * Build an index from notes, resolving `[[Name]]` to `Name.md`.
 *
 * @param notes - The notes.
 * @returns The loaded index.
 */
function indexOf(notes: NoteInput[]): ResearchIndex {
  const index = new ResearchIndex({
    resolve: (link) => {
      const m = /^\[\[([^\]|#]+)/.exec(link);
      return m ? `${m[1]}.md` : null;
    },
  });
  index.load(notes);
  return index;
}

/**
 * Questions Q1 and Q2; claims A (Q1), A2 (Q1), B (Q2), AB (both, listed Q2 first), and None
 * (no questions, or only broken ones); root, child, grandchild and unattached arguments; and
 * sources reaching one, several or no questions.
 *
 * @returns The loaded index.
 */
function vault(): ResearchIndex {
  return indexOf([
    n("Q1", { type: "research-question" }),
    n("Q2", { type: "research-question" }),
    n("A", { type: "claim", questions: ["[[Q1]]"] }),
    n("A2", { type: "claim", questions: ["[[Q1]]"] }),
    n("B", { type: "claim", questions: ["[[Q2]]"] }),
    n("AB", { type: "claim", questions: ["[[Q2]]", "[[Q1]]", "[[Q2]]"] }),
    n("None", { type: "claim", questions: ["[[Missing]]", "[[A]]"] }),
    n("Root", { type: "argument", claim: "[[AB]]" }),
    n("Child", { type: "argument", parent: "[[Root]]", supports: "P1" }),
    n("Grandchild", { type: "argument", parent: "[[Child]]", supports: "P1" }),
    n("Loose", { type: "argument" }),
    n("LoopA", { type: "argument", parent: "[[LoopB]]", supports: "P1" }),
    n("LoopB", { type: "argument", parent: "[[LoopA]]", supports: "P1" }),
    n("Orphan", { type: "argument", parent: "[[Gone]]", supports: "P1" }),
    source("one", ["A", "A2"]),
    source("many", ["B", "A", "AB"]),
    source("bare", []),
    source("unasked", ["None"]),
    source("broken", ["Missing", "Q1"]),
    n("Plain", {}),
  ]);
}

describe("questionsForNote", () => {
  const index = vault();

  it("gives a question note itself", () => {
    expect(questionsForNote(index, "Q1.md")).toEqual(["Q1.md"]);
  });

  it("gives a claim's one question", () => {
    expect(questionsForNote(index, "A.md")).toEqual(["Q1.md"]);
  });

  it("gives every question of a claim that serves several, sorted by id with no repeats", () => {
    expect(questionsForNote(index, "AB.md")).toEqual(["Q1.md", "Q2.md"]);
  });

  it("gives nothing for a claim whose question links are missing or broken", () => {
    expect(questionsForNote(index, "None.md")).toEqual([]);
  });

  it("gives a root argument its claim's questions", () => {
    expect(questionsForNote(index, "Root.md")).toEqual(["Q1.md", "Q2.md"]);
  });

  it("gives a child argument its root claim's questions, at any depth", () => {
    expect(questionsForNote(index, "Child.md")).toEqual(["Q1.md", "Q2.md"]);
    expect(questionsForNote(index, "Grandchild.md")).toEqual(["Q1.md", "Q2.md"]);
  });

  it("gives nothing for an unattached argument or one whose parent chain loops or breaks", () => {
    expect(questionsForNote(index, "Loose.md")).toEqual([]);
    expect(questionsForNote(index, "LoopA.md")).toEqual([]);
    expect(questionsForNote(index, "Orphan.md")).toEqual([]);
  });

  it("gives a source the one question its evidence links reach, once", () => {
    expect(questionsForNote(index, "one.md")).toEqual(["Q1.md"]);
  });

  it("gives a source every question its evidence links reach, sorted with no repeats", () => {
    expect(questionsForNote(index, "many.md")).toEqual(["Q1.md", "Q2.md"]);
  });

  it("gives nothing for a source with no evidence links or links only to claims without questions", () => {
    expect(questionsForNote(index, "bare.md")).toEqual([]);
    expect(questionsForNote(index, "unasked.md")).toEqual([]);
  });

  it("ignores evidence links the index rejects", () => {
    expect(questionsForNote(index, "broken.md")).toEqual([]);
    // A duplicate finding's evidence links are dropped along with it.
    const dup = indexOf([
      n("Q1", { type: "research-question" }),
      n("Q2", { type: "research-question" }),
      n("A", { type: "claim", questions: ["[[Q1]]"] }),
      n("B", { type: "claim", questions: ["[[Q2]]"] }),
      source("first", ["A"]),
      n("second", {
        type: "source",
        citekey: "second",
        findings: [
          { id: "f-first-1", text: "Copied" },
          { id: "f-second-1", text: "Own" },
        ],
        evidence: [
          { finding: "f-first-1", claim: "[[B]]", stance: "supports", weight: "moderate" },
          { finding: "f-second-1", claim: "[[A]]", stance: "supports", weight: "moderate" },
        ],
      }),
    ]);
    expect(questionsForNote(dup, "second.md")).toEqual(["Q1.md"]);
  });

  it("gives nothing for an unrelated or unknown note", () => {
    expect(questionsForNote(index, "Plain.md")).toEqual([]);
    expect(questionsForNote(index, "Nowhere.md")).toEqual([]);
  });
});
