/**
 * Tests for `parseNote`: a note's properties as a plain object → the typed research model.
 */
import { describe, expect, it } from "vitest";
import { parseNote, type ParseOptions } from "../src/parseNote";

/** Options shared by most tests: the default weight scale and a note named after its id. */
const OPTS: ParseOptions = { basename: "lee2025SparseAttention" };

/**
 * Parse properties for a note with id `n.md`.
 *
 * @param properties - The note's properties.
 * @param options - Parse options; defaults to {@link OPTS}.
 * @returns The parse result.
 */
const parse = (properties: unknown, options: ParseOptions = OPTS) =>
  parseNote("n.md", properties, options);

describe("parseNote: note type (row 1)", () => {
  it.each(["research-question", "claim", "argument", "source"])("recognises %s", (type) => {
    expect(parse({ type }).note?.kind).toBe(type);
  });

  it.each([[{ type: "daily" }], [{}], [null], [undefined], ["text"], [{ type: 3 }]])(
    "ignores %j",
    (properties) => {
      expect(parse(properties)).toEqual({ note: null, problems: [] });
    },
  );
});

describe("parseNote: questions", () => {
  it("keeps the id and status", () => {
    expect(parse({ type: "research-question", status: "open" }).note).toEqual({
      kind: "research-question",
      id: "n.md",
      status: "open",
    });
  });
});

describe("parseNote: claims (row 2, row 6)", () => {
  it("reads questions and assessment", () => {
    const { note, problems } = parse({
      type: "claim",
      questions: ["[[Q1]]", "[[Q2]]"],
      assessment: "doubted",
    });
    expect(note).toEqual({
      kind: "claim",
      id: "n.md",
      questions: ["[[Q1]]", "[[Q2]]"],
      assessment: "doubted",
    });
    expect(problems).toEqual([]);
  });

  it("reads a missing assessment as unassessed, without a problem", () => {
    const { note, problems } = parse({ type: "claim" });
    expect(note).toMatchObject({ assessment: "unassessed", questions: [] });
    expect(problems).toEqual([]);
  });

  it("reads an unknown assessment as unassessed and records a problem", () => {
    const { note, problems } = parse({ type: "claim", assessment: "maybe" });
    expect(note).toMatchObject({ assessment: "unassessed" });
    expect(problems).toEqual([
      { note: "n.md", property: "assessment", message: expect.stringContaining("maybe") },
    ]);
  });

  it("accepts a single string where a list is expected", () => {
    expect(parse({ type: "claim", questions: "[[Q1]]" }).note).toMatchObject({
      questions: ["[[Q1]]"],
    });
  });

  it("drops non-string list entries with a problem", () => {
    const { note, problems } = parse({ type: "claim", questions: ["[[Q1]]", 4, null] });
    expect(note).toMatchObject({ questions: ["[[Q1]]"] });
    expect(problems).toHaveLength(2);
  });
});

describe("parseNote: sources (row 3)", () => {
  it("reads the flat properties", () => {
    const { note } = parse({
      type: "source",
      citekey: "lee2025",
      "source-type": "paper",
      authors: ["Lee", "Park"],
      year: 2025,
      doi: "10.1/x",
      quality: "high",
    });
    expect(note).toEqual({
      kind: "source",
      id: "n.md",
      citekey: "lee2025",
      sourceType: "paper",
      authors: ["Lee", "Park"],
      year: 2025,
      doi: "10.1/x",
      quality: "high",
      findings: [],
      evidence: [],
    });
  });

  it("falls back to the note's basename for a missing citekey", () => {
    expect(parse({ type: "source" }).note).toMatchObject({ citekey: "lee2025SparseAttention" });
  });

  it("reads a year written as a string", () => {
    expect(parse({ type: "source", year: "2024" }).note).toMatchObject({ year: 2024 });
  });

  it("reads an evaluation's method, result and confidence", () => {
    expect(
      parse({
        type: "source",
        "source-type": "evaluation",
        method: "replication",
        result: "recall drops 38%",
        confidence: "medium",
      }).note,
    ).toMatchObject({
      sourceType: "evaluation",
      method: "replication",
      result: "recall drops 38%",
      confidence: "medium",
    });
  });
});

describe("parseNote: findings and evidence links (row 4)", () => {
  const finding = { id: "f-lee2025-k3x9", text: "Recall drops", locator: "p. 7" };
  const link = {
    finding: "f-lee2025-k3x9",
    claim: "[[C]]",
    stance: "contradicts",
    weight: "moderate",
    note: "multi-hop",
  };

  it("reads well-formed findings and evidence links", () => {
    const { note, problems } = parse({ type: "source", findings: [finding], evidence: [link] });
    expect(problems).toEqual([]);
    expect(note).toMatchObject({
      findings: [{ ...finding, source: "n.md" }],
      evidence: [{ ...link, source: "n.md" }],
    });
  });

  it("leaves out the locator and note when they are missing", () => {
    const { note } = parse({
      type: "source",
      findings: [{ id: "f-a-1111", text: "T" }],
      evidence: [{ finding: "f-a-1111", claim: "[[C]]", stance: "supports", weight: "weak" }],
    });
    expect(note).toMatchObject({
      findings: [{ id: "f-a-1111", text: "T", source: "n.md" }],
      evidence: [
        { finding: "f-a-1111", claim: "[[C]]", stance: "supports", weight: "weak", source: "n.md" },
      ],
    });
  });

  it.each([
    ["missing id", { text: "T" }],
    ["missing text", { id: "f-a-1111" }],
    ["not an object", "f-a-1111"],
  ])("drops a finding with a %s and records a problem", (_, bad) => {
    const { note, problems } = parse({ type: "source", findings: [finding, bad] });
    expect(note).toMatchObject({ findings: [{ id: finding.id }] });
    expect(problems).toEqual([{ note: "n.md", property: "findings", message: expect.any(String) }]);
  });

  it.each([
    ["an unknown stance", { stance: "refutes" }],
    ["an unknown weight", { weight: "huge" }],
    ["a finding the source doesn't have", { finding: "f-other-0000" }],
    ["no claim", { claim: undefined }],
  ])("drops an evidence link with %s and records a problem", (_, change) => {
    const { note, problems } = parse({
      type: "source",
      findings: [finding],
      evidence: [link, { ...link, ...change }],
    });
    expect(note).toMatchObject({ evidence: [link] });
    expect(problems).toEqual([{ note: "n.md", property: "evidence", message: expect.any(String) }]);
  });

  it("checks weights against the configured scale", () => {
    const { note, problems } = parse(
      { type: "source", findings: [finding], evidence: [{ ...link, weight: "high" }] },
      { ...OPTS, weights: ["low", "high"] },
    );
    expect(problems).toEqual([]);
    expect(note).toMatchObject({ evidence: [{ weight: "high" }] });
  });

  it("records a problem when findings is not a list", () => {
    const { note, problems } = parse({ type: "source", findings: "lots" });
    expect(note).toMatchObject({ findings: [] });
    expect(problems).toHaveLength(1);
  });
});

describe("parseNote: arguments (row 5)", () => {
  it("reads the link properties and form verdict", () => {
    expect(
      parse({
        type: "argument",
        parent: "[[C1]]",
        supports: "P1",
        "fan-verdict": "sound-form",
      }).note,
    ).toEqual({
      kind: "argument",
      id: "n.md",
      parent: "[[C1]]",
      supports: "P1",
      formVerdict: "sound-form",
    });
  });

  it("keeps both claim and parent without a problem (FAN-link is M5)", () => {
    const { note, problems } = parse({ type: "argument", claim: "[[C]]", parent: "[[P]]" });
    expect(note).toMatchObject({ claim: "[[C]]", parent: "[[P]]", formVerdict: "unreviewed" });
    expect(problems).toEqual([]);
  });

  it("reads an unknown verdict as unreviewed and records a problem", () => {
    const { note, problems } = parse({ type: "argument", "fan-verdict": "great" });
    expect(note).toMatchObject({ formVerdict: "unreviewed" });
    expect(problems).toHaveLength(1);
  });
});
