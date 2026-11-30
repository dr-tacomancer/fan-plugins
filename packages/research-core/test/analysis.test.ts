/**
 * Tests for the figures a dashboard derives from the index: evidence balance, research
 * directions, question summaries, recently linked findings and unattached arguments
 * (`docs/implementation-plan.md` §5.2).
 */
import { describe, expect, it } from "vitest";
import { ResearchIndex, type NoteInput } from "../src/ResearchIndex";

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

/** One evidence link as written in a source's frontmatter. */
type Link = [finding: string, claim: string, stance: string, weight: string];

/**
 * Make a source note whose findings are the ones its links cite.
 *
 * @param name - Basename and citekey.
 * @param links - Its evidence links; finding ids are `f-<name>-<suffix>` built from the first item.
 * @param extra - Further properties (year, source-type).
 * @param modified - Optional modification time in ms.
 * @returns The note input.
 */
function source(
  name: string,
  links: Link[],
  extra: Record<string, unknown> = {},
  modified?: number,
): NoteInput {
  const ids = [...new Set(links.map(([f]) => `f-${name}-${f}`))];
  return n(
    name,
    {
      type: "source",
      citekey: name,
      findings: ids.map((id) => ({ id, text: `text of ${id}`, locator: "p. 1" })),
      evidence: links.map(([f, claim, stance, weight]) => ({
        finding: `f-${name}-${f}`,
        claim: `[[${claim}]]`,
        stance,
        weight,
      })),
      ...extra,
    },
    modified,
  );
}

/**
 * Make a claim note on question `Q`.
 *
 * @param name - The basename.
 * @param assessment - Optional assessment.
 * @returns The note input.
 */
const claim = (name: string, assessment?: string): NoteInput =>
  n(name, { type: "claim", questions: ["[[Q]]"], ...(assessment ? { assessment } : {}) });

const QUESTION = n("Q", { type: "research-question", status: "open" });

/**
 * Load notes into an index that resolves `[[Name]]` to `Name.md`.
 *
 * @param notes - The notes.
 * @param weights - Optional weight scale.
 * @returns The loaded index.
 */
function load(notes: NoteInput[], weights?: readonly string[]): ResearchIndex {
  const known = new Set(notes.map((x) => x.id));
  const index = new ResearchIndex({
    resolve: (link) => {
      const m = /^\[\[([^|\]]+)\]\]$/.exec(link.trim());
      const id = m ? `${m[1]}.md` : null;
      return id && known.has(id) ? id : null;
    },
    ...(weights ? { weights } : {}),
  });
  index.load(notes);
  return index;
}

const NOW = { currentYear: 2026 };

describe("balance", () => {
  it("sums each supporting and contradicting link's position in the weight scale", () => {
    const index = load([
      QUESTION,
      claim("C"),
      source("a", [
        ["1", "C", "supports", "weak"],
        ["2", "C", "supports", "strong"],
        ["3", "C", "contradicts", "moderate"],
      ]),
    ]);
    expect(index.balance("C.md")).toMatchObject({ supporting: 4, contradicting: 2 });
  });

  it("counts qualifies and related links but leaves them out of the weights", () => {
    const index = load([
      QUESTION,
      claim("C"),
      source("a", [
        ["1", "C", "qualifies", "strong"],
        ["2", "C", "related", "strong"],
        ["3", "C", "related", "weak"],
      ]),
    ]);
    expect(index.balance("C.md")).toEqual({
      supporting: 0,
      contradicting: 0,
      counts: { supports: 0, contradicts: 0, qualifies: 1, related: 2 },
    });
  });

  it("follows a custom weight scale", () => {
    const scale = ["tiny", "small", "medium", "large", "huge"];
    const index = load(
      [
        QUESTION,
        claim("C"),
        source("a", [
          ["1", "C", "supports", "huge"],
          ["2", "C", "contradicts", "small"],
        ]),
      ],
      scale,
    );
    expect(index.balance("C.md")).toMatchObject({ supporting: 5, contradicting: 2 });
  });
});

describe("directions: thin evidence", () => {
  it("flags a claim with fewer than N distinct sources that have a non-related link", () => {
    const index = load([
      QUESTION,
      claim("C"),
      source("a", [
        ["1", "C", "supports", "weak"],
        ["2", "C", "supports", "weak"],
      ]),
      source("b", [["1", "C", "related", "weak"]]),
      source("e", [["1", "C", "supports", "weak"]], { "source-type": "evaluation" }),
    ]);
    expect(index.directions("Q.md", NOW)).toEqual([{ kind: "thin", claim: "C.md", sources: 2 }]);
    expect(index.directions("Q.md", { ...NOW, thinBelow: 2 })).toEqual([]);
  });

  it("flags a claim with no evidence at all", () => {
    const index = load([QUESTION, claim("C")]);
    expect(index.directions("Q.md", NOW)).toEqual([{ kind: "thin", claim: "C.md", sources: 0 }]);
  });
});

describe("directions: stale evidence", () => {
  /**
   * A claim backed by three sources from the given years, so it is never thin.
   *
   * @param years - Years of the three sources; `undefined` leaves the year out.
   * @returns The notes.
   */
  const dated = (years: (number | undefined)[]): NoteInput[] => [
    QUESTION,
    claim("C"),
    ...years.map((year, i) =>
      source(`s${i}`, [["1", "C", "supports", "weak"]], year === undefined ? {} : { year }),
    ),
  ];

  it("flags a claim whose newest source is older than the window", () => {
    expect(load(dated([2020, 2022, 2021])).directions("Q.md", NOW)).toEqual([
      { kind: "stale", claim: "C.md", newestYear: 2022 },
    ]);
  });

  it("does not flag a source exactly at the window's edge", () => {
    expect(load(dated([2020, 2023, undefined])).directions("Q.md", NOW)).toEqual([]);
  });

  it("follows the recency window setting", () => {
    expect(load(dated([2020, 2023, 2021])).directions("Q.md", { ...NOW, recencyYears: 2 })).toEqual(
      [{ kind: "stale", claim: "C.md", newestYear: 2023 }],
    );
  });

  it("ignores sources without a year and never flags a claim with no dated source", () => {
    expect(load(dated([undefined, undefined, undefined])).directions("Q.md", NOW)).toEqual([]);
  });
});

describe("directions: evaluation disagreements", () => {
  it("flags each evaluation that opposes published sources, counting opposing findings", () => {
    const index = load([
      QUESTION,
      claim("C"),
      source("a", [
        ["1", "C", "supports", "weak"],
        ["2", "C", "supports", "weak"],
      ]),
      source("b", [
        ["1", "C", "supports", "weak"],
        ["2", "C", "qualifies", "weak"],
      ]),
      source("e", [["1", "C", "contradicts", "strong"]], { "source-type": "evaluation" }),
    ]);
    expect(index.directions("Q.md", NOW)).toEqual([
      { kind: "evaluation-disagreement", claim: "C.md", evaluation: "e.md", opposing: 3 },
    ]);
  });

  it("never counts qualifies, or another evaluation, as a disagreement", () => {
    const index = load([
      QUESTION,
      claim("C"),
      source("a", [["1", "C", "qualifies", "weak"]]),
      source("e", [["1", "C", "contradicts", "weak"]], { "source-type": "evaluation" }),
      source("g", [["1", "C", "supports", "weak"]], { "source-type": "evaluation" }),
    ]);
    expect(index.directions("Q.md", NOW)).toEqual([]);
  });
});

describe("directions: assessment mismatches", () => {
  /**
   * A claim with the given assessment and weights, backed by three sources.
   *
   * @param assessment - The claim's assessment.
   * @param s - Weight of the supporting link.
   * @param c - Weight of the contradicting link.
   * @returns The directions for question Q.
   */
  const mismatch = (assessment: string, s: string, c: string) =>
    load([
      QUESTION,
      claim("C", assessment),
      source("a", [["1", "C", "supports", s]]),
      source("b", [["1", "C", "contradicts", c]]),
      source("x", [["1", "C", "qualifies", "weak"]]),
    ]).directions("Q.md", NOW);

  it("flags an accepted claim that leans against, and a rejected claim that leans for", () => {
    expect(mismatch("accepted", "weak", "strong")).toEqual([
      {
        kind: "assessment-mismatch",
        claim: "C.md",
        assessment: "accepted",
        supporting: 1,
        contradicting: 3,
      },
    ]);
    expect(mismatch("rejected", "strong", "weak")).toEqual([
      {
        kind: "assessment-mismatch",
        claim: "C.md",
        assessment: "rejected",
        supporting: 3,
        contradicting: 1,
      },
    ]);
  });

  it("never flags equal weights, doubted or unassessed claims", () => {
    expect(mismatch("accepted", "moderate", "moderate")).toEqual([]);
    expect(mismatch("doubted", "weak", "strong")).toEqual([]);
    expect(mismatch("unassessed", "strong", "weak")).toEqual([]);
  });
});

describe("directions: scope and order", () => {
  it("covers only the question's claims, ordered by kind and then claim", () => {
    const index = load([
      QUESTION,
      n("Other", { type: "research-question" }),
      claim("B", "accepted"),
      claim("A"),
      n("Elsewhere", { type: "claim", questions: ["[[Other]]"] }),
      source("s", [["1", "B", "contradicts", "weak"]], { year: 2010 }),
    ]);
    expect(index.directions("Q.md", NOW).map((d) => [d.kind, d.claim])).toEqual([
      ["thin", "A.md"],
      ["thin", "B.md"],
      ["stale", "B.md"],
      ["assessment-mismatch", "B.md"],
    ]);
  });
});

describe("questionSummary", () => {
  it("counts claims, distinct sources, findings, evaluations, stances and root arguments", () => {
    const index = load([
      QUESTION,
      claim("C1"),
      claim("C2"),
      source("a", [
        ["1", "C1", "supports", "weak"],
        ["1", "C2", "contradicts", "weak"],
        ["2", "C2", "related", "weak"],
      ]),
      source("e", [["1", "C1", "contradicts", "weak"]], { "source-type": "evaluation" }),
      source("u", [["1", "Unlinked", "supports", "weak"]]),
      n("A1", { type: "argument", claim: "[[C1]]" }),
      n("A2", { type: "argument", claim: "[[C2]]" }),
      n("A3", { type: "argument", parent: "[[A1]]", supports: "P1" }),
    ]);
    expect(index.questionSummary("Q.md")).toEqual({
      claims: 2,
      sources: 2,
      findings: 3,
      evaluations: 1,
      supportingFindings: 1,
      contradictingFindings: 2,
      arguments: 2,
    });
  });
});

describe("recentLinks", () => {
  it("orders by source modification time, then later list position, and skips unresolved claims", () => {
    const index = load([
      QUESTION,
      claim("C"),
      source(
        "old",
        [
          ["1", "C", "supports", "weak"],
          ["2", "C", "supports", "weak"],
        ],
        {},
        1000,
      ),
      source(
        "new",
        [
          ["1", "C", "contradicts", "weak"],
          ["2", "Missing", "supports", "weak"],
        ],
        {},
        2000,
      ),
      source("undated", [["1", "C", "related", "weak"]]),
    ]);
    expect(index.recentLinks(3).map((r) => [r.entry.finding.id, r.claim])).toEqual([
      ["f-new-1", "C.md"],
      ["f-old-2", "C.md"],
      ["f-old-1", "C.md"],
    ]);
    expect(index.recentLinks(10)).toHaveLength(4);
  });
});

describe("unattachedArguments", () => {
  it("lists arguments with neither claim nor parent", () => {
    const index = load([
      QUESTION,
      claim("C"),
      n("Root", { type: "argument", claim: "[[C]]" }),
      n("Child", { type: "argument", parent: "[[Root]]", supports: "P1" }),
      n("Loose", { type: "argument" }),
    ]);
    expect(index.unattachedArguments().map((a) => a.id)).toEqual(["Loose.md"]);
  });
});

describe("weight scale", () => {
  it("keeps the scale the notes were parsed with until the next load", () => {
    let scale = ["weak", "moderate", "strong"];
    const notes = [QUESTION, claim("C"), source("a", [["1", "C", "supports", "strong"]])];
    const index = new ResearchIndex({
      resolve: (link) => (link === "[[C]]" ? "C.md" : link === "[[Q]]" ? "Q.md" : null),
      get weights() {
        return scale;
      },
    });
    index.load(notes);
    scale = ["strong", "weak"];
    expect(index.balance("C.md").supporting).toBe(3);
    index.load(notes);
    expect(index.balance("C.md").supporting).toBe(1);
  });
});

describe("isLoaded", () => {
  it("is false until the first load", () => {
    const index = new ResearchIndex({ resolve: () => null });
    expect(index.isLoaded()).toBe(false);
    index.load([]);
    expect(index.isLoaded()).toBe(true);
  });
});

describe("title", () => {
  it("is the note's basename", () => {
    expect(load([QUESTION]).title("Q.md")).toBe("Q");
    expect(load([QUESTION]).title("nope.md")).toBeUndefined();
  });
});
