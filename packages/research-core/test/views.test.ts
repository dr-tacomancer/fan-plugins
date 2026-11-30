/**
 * Tests for the host-neutral display models of the research dashboard and the tracker panel:
 * the rows, wording and actions every host shows.
 */
import { describe, expect, it } from "vitest";
import { ResearchIndex, type NoteInput } from "../src/ResearchIndex";
import { dashboardModel, trackerModel } from "../src/views";

/**
 * Make a note input whose id is `<name>.md`.
 *
 * @param name - The basename.
 * @param properties - Its properties.
 * @param modified - Optional modification time in ms.
 * @returns The note input.
 */
const n = (name: string, properties: Record<string, unknown>, modified?: number): NoteInput => ({
  id: `${name}.md`,
  basename: name,
  properties,
  ...(modified === undefined ? {} : { modified }),
});

/**
 * A sample vault: question Q with a contested accepted claim backed by an evaluation and two
 * papers, a claim with no evidence, a parked question Q2 and an unattached argument.
 *
 * @returns The notes.
 */
function vault(): NoteInput[] {
  return [
    n("Q", { type: "research-question", status: "active" }),
    n("Q2", { type: "research-question", status: "parked" }),
    n("Recall holds", { type: "claim", questions: ["[[Q]]"], assessment: "accepted" }),
    n("No retraining", { type: "claim", questions: ["[[Q]]", "[[Q2]]"] }),
    n(
      "lee",
      {
        type: "source",
        citekey: "lee",
        year: 2025,
        findings: [
          { id: "f-lee-1", text: "Recall drops 40%", locator: "p. 7" },
          { id: "f-lee-2", text: "Recall holds to 16k" },
        ],
        evidence: [
          { finding: "f-lee-2", claim: "[[Recall holds]]", stance: "supports", weight: "weak" },
          {
            finding: "f-lee-1",
            claim: "[[Recall holds]]",
            stance: "contradicts",
            weight: "strong",
          },
        ],
      },
      2000,
    ),
    n(
      "chen",
      {
        type: "source",
        citekey: "chen",
        year: 2024,
        findings: [{ id: "f-chen-1", text: "Recall fine at 8k" }],
        evidence: [
          { finding: "f-chen-1", claim: "[[Recall holds]]", stance: "supports", weight: "weak" },
        ],
      },
      1000,
    ),
    n(
      "E-02",
      {
        type: "source",
        citekey: "E-02",
        "source-type": "evaluation",
        year: 2026,
        findings: [{ id: "f-E-02-1", text: "Recall below 60%" }],
        evidence: [
          {
            finding: "f-E-02-1",
            claim: "[[Recall holds]]",
            stance: "contradicts",
            weight: "moderate",
          },
        ],
      },
      3000,
    ),
    n("C1", { type: "argument", claim: "[[Recall holds]]", "fan-verdict": "sound-form" }),
    n("C2", { type: "argument", claim: "[[Recall holds]]" }),
    n("Loose", { type: "argument" }),
  ];
}

/**
 * Load the sample vault.
 *
 * @returns The index.
 */
function load(): ResearchIndex {
  const notes = vault();
  const known = new Set(notes.map((x) => x.id));
  const index = new ResearchIndex({
    resolve: (link) => {
      const m = /^\[\[([^|\]]+)\]\]$/.exec(link.trim());
      const id = m ? `${m[1]}.md` : null;
      return id && known.has(id) ? id : null;
    },
  });
  index.load(notes);
  return index;
}

const OPTIONS = { currentYear: 2026 };

describe("dashboardModel", () => {
  const model = dashboardModel(load(), "Q.md", OPTIONS)!;

  it("is undefined for a note that isn't a question", () => {
    expect(dashboardModel(load(), "lee.md", OPTIONS)).toBeUndefined();
  });

  it("heads the dashboard with the question's title, status and source counts", () => {
    expect(model.question).toEqual({ id: "Q.md", title: "Q", status: "active" });
    expect(model.stats).toBe("3 sources · 4 findings · 1 evaluation");
  });

  it("summarises claims, findings, arguments and directions in cards", () => {
    expect(model.cards).toEqual([
      { label: "Claims", value: 2, detail: "1 thin" },
      { label: "Findings", value: 4, detail: "2 support · 2 contradict" },
      { label: "Arguments", value: 2, detail: "1 unreviewed" },
      // 3 evidence directions, plus 2 unaddressed contradictions (M5): no FAN cites either
      // contradicting finding.
      { label: "Directions", value: 5, detail: "" },
    ]);
  });

  it("shows each claim's balance, assessment, evidence and root arguments", () => {
    expect(model.claims).toEqual([
      {
        id: "No retraining.md",
        title: "No retraining",
        supporting: 0,
        contradicting: 0,
        assessment: "unassessed",
        detail: "0 findings · 0 sources",
        arguments: [],
      },
      {
        id: "Recall holds.md",
        title: "Recall holds",
        supporting: 2,
        contradicting: 5,
        assessment: "accepted",
        detail: "4 findings · 3 sources",
        arguments: [
          { id: "C1.md", title: "C1", verdict: "sound-form", detail: "no FAN yet" },
          { id: "C2.md", title: "C2", verdict: "unreviewed", detail: "no FAN yet" },
        ],
      },
    ]);
  });

  it("words each research direction and offers actions", () => {
    // Argument-based directions are covered in argumentViews.test.ts.
    const evidenceKinds = ["thin", "stale", "evaluation-disagreement", "assessment-mismatch"];
    expect(model.directions.filter((d) => evidenceKinds.includes(d.kind))).toEqual([
      {
        kind: "thin",
        tag: "thin",
        text: "“No retraining” has no evidence yet",
        actions: [
          { label: "Open claim", action: { kind: "open-note", note: "No retraining.md" } },
          {
            label: "Promote to question",
            action: { kind: "promote-to-question", claim: "No retraining.md" },
          },
        ],
      },
      {
        kind: "evaluation-disagreement",
        tag: "evaluation",
        text: "E-02 disagrees with 2 published findings on “Recall holds”",
        actions: [
          { label: "Open evaluation", action: { kind: "open-note", note: "E-02.md" } },
          { label: "Open claim", action: { kind: "open-note", note: "Recall holds.md" } },
        ],
      },
      {
        kind: "assessment-mismatch",
        tag: "assessment",
        text: "“Recall holds” is accepted, but its evidence leans against it (2 · 5)",
        actions: [{ label: "Open claim", action: { kind: "open-note", note: "Recall holds.md" } }],
      },
    ]);
  });
});

describe("dashboardModel: other direction wording", () => {
  /**
   * The direction texts for one claim backed by the given sources.
   *
   * @param sources - Year and stance of each source.
   * @param assessment - The claim's assessment.
   * @returns The direction texts.
   */
  function texts(sources: [number, string][], assessment = "unassessed"): string[] {
    const notes = [
      n("Q", { type: "research-question" }),
      n("T", { type: "claim", questions: ["[[Q]]"], assessment }),
      ...sources.map(([year, stance], i) =>
        n(`s${i}`, {
          type: "source",
          year,
          findings: [{ id: `f-s${i}-1`, text: "x" }],
          evidence: [{ finding: `f-s${i}-1`, claim: "[[T]]", stance, weight: "strong" }],
        }),
      ),
    ];
    const index = new ResearchIndex({
      resolve: (link) => (link === "[[T]]" ? "T.md" : link === "[[Q]]" ? "Q.md" : null),
    });
    index.load(notes);
    return dashboardModel(index, "Q.md", OPTIONS)!.directions.map((d) => d.text);
  }

  it("counts sources for thin evidence and names the year for stale evidence", () => {
    expect(texts([[2020, "supports"]])).toEqual([
      "“T” rests on 1 source",
      "“T”: newest evidence is from 2020",
    ]);
  });

  it("says a claim with only related links rests on 0 sources, not that it has no evidence", () => {
    expect(texts([[2026, "related"]])).toEqual(["“T” rests on 0 sources"]);
  });

  it("words a rejected claim whose evidence leans towards it", () => {
    expect(
      texts(
        [
          [2026, "supports"],
          [2026, "supports"],
          [2026, "contradicts"],
        ],
        "rejected",
      ),
    ).toEqual(["“T” is rejected, but its evidence leans towards it (6 · 3)"]);
  });
});

describe("dashboardModel: claim detail", () => {
  it("adds qualifies and related counts when there are any", () => {
    const notes = [
      n("Q", { type: "research-question" }),
      n("T", { type: "claim", questions: ["[[Q]]"] }),
      n("s", {
        type: "source",
        findings: [
          { id: "f-s-1", text: "x" },
          { id: "f-s-2", text: "y" },
        ],
        evidence: [
          { finding: "f-s-1", claim: "[[T]]", stance: "qualifies", weight: "weak" },
          { finding: "f-s-2", claim: "[[T]]", stance: "related", weight: "weak" },
          { finding: "f-s-1", claim: "[[T]]", stance: "related", weight: "weak" },
        ],
      }),
    ];
    const index = new ResearchIndex({
      resolve: (link) => (link === "[[T]]" ? "T.md" : link === "[[Q]]" ? "Q.md" : null),
    });
    index.load(notes);
    expect(dashboardModel(index, "Q.md", OPTIONS)!.claims[0]!.detail).toBe(
      "2 findings · 1 source · 1 qualifies · 2 related",
    );
  });
});

describe("trackerModel", () => {
  const model = trackerModel(load(), { recent: 3 });

  it("lists questions with status, claim and argument counts", () => {
    expect(model.questions).toEqual([
      { id: "Q.md", title: "Q", detail: "active · 2 claims · 2 arguments" },
      { id: "Q2.md", title: "Q2", detail: "parked · 1 claim · 0 arguments" },
    ]);
  });

  it("lists the most recently linked findings with source, claim and stance", () => {
    expect(model.recent).toEqual([
      {
        finding: "Recall below 60%",
        source: "E-02",
        claim: "Recall holds",
        stance: "contradicts",
        open: { kind: "open-note", note: "E-02.md" },
      },
      {
        finding: "Recall drops 40%",
        source: "lee · p. 7",
        claim: "Recall holds",
        stance: "contradicts",
        open: { kind: "open-note", note: "lee.md" },
      },
      {
        finding: "Recall holds to 16k",
        source: "lee",
        claim: "Recall holds",
        stance: "supports",
        open: { kind: "open-note", note: "lee.md" },
      },
    ]);
  });

  it("lists unattached arguments", () => {
    expect(model.unattached).toEqual([{ id: "Loose.md", title: "Loose" }]);
  });

  it("shows five recent links by default", () => {
    expect(trackerModel(load()).recent).toHaveLength(4);
  });
});
