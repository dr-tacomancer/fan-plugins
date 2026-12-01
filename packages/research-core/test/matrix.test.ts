/**
 * Tests for the host-neutral evidence matrix model: which claims become columns, which sources
 * become rows and in what order, the stance chips and accessible label of each cell, and keyboard
 * navigation between neighbouring cells.
 */
import { describe, expect, it } from "vitest";
import {
  matrixModel,
  matrixNeighbour,
  type MatrixDirection,
  type MatrixModel,
} from "../src/matrix";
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
 * A source note whose findings are made from the evidence links it lists.
 *
 * @param citekey - The citekey and basename.
 * @param extra - Other properties (year, quality, source-type).
 * @param links - Evidence links as [claim name, stance, weight].
 * @returns The note input.
 */
function source(
  citekey: string,
  extra: Record<string, unknown>,
  links: [string, string, string][],
): NoteInput {
  return n(citekey, {
    type: "source",
    citekey,
    ...extra,
    findings: links.map((_, i) => ({ id: `f-${citekey}-${i + 1}`, text: `Finding ${i + 1}` })),
    evidence: links.map(([claim, stance, weight], i) => ({
      finding: `f-${citekey}-${i + 1}`,
      claim: `[[${claim}]]`,
      stance,
      weight,
    })),
  });
}

/**
 * Build an index from notes, resolving `[[Name]]` to `Name.md`.
 *
 * @param notes - The notes.
 * @param weights - An optional weight scale.
 * @returns The loaded index.
 */
function indexOf(notes: NoteInput[], weights?: readonly string[]): ResearchIndex {
  const index = new ResearchIndex({
    resolve: (link) => {
      const m = /^\[\[([^\]|#]+)/.exec(link);
      return m ? `${m[1]}.md` : null;
    },
    ...(weights ? { weights } : {}),
  });
  index.load(notes);
  return index;
}

/**
 * A question Q with claims A, B and an unlinked claim Z, a second question Q2 with claim X, and
 * sources in deliberately scrambled order.
 *
 * @returns The notes.
 */
function vault(): NoteInput[] {
  return [
    n("Q", { type: "research-question" }),
    n("Q2", { type: "research-question" }),
    n("B", { type: "claim", questions: ["[[Q]]"] }),
    n("A", { type: "claim", questions: ["[[Q]]"] }),
    n("Z", { type: "claim", questions: ["[[Q]]"] }),
    n("X", { type: "claim", questions: ["[[Q2]]"] }),
    source("nodate", { quality: "low" }, [["A", "related", "weak"]]),
    source("zed", { year: 2020, quality: "high" }, [
      ["A", "supports", "strong"],
      ["A", "supports", "weak"],
      ["A", "contradicts", "moderate"],
    ]),
    source("alpha", { year: 2020 }, [
      ["B", "related", "weak"],
      ["B", "qualifies", "moderate"],
      ["B", "contradicts", "weak"],
      ["B", "supports", "moderate"],
    ]),
    source("early", { year: 2018, quality: "medium" }, [["B", "supports", "weak"]]),
    source("eval", { "source-type": "evaluation", year: 2010, quality: "n/a" }, [
      ["A", "contradicts", "strong"],
    ]),
    source("eval-old", { "source-type": "evaluation" }, [["A", "supports", "weak"]]),
    source("other", { year: 2000 }, [["X", "supports", "strong"]]),
  ];
}

describe("matrixModel", () => {
  const index = indexOf(vault());
  const model = matrixModel(index, "Q.md")!;

  it("returns undefined for a note that isn't a research question", () => {
    expect(matrixModel(index, "A.md")).toBeUndefined();
    expect(matrixModel(index, "missing.md")).toBeUndefined();
  });

  it("gives every claim of the question a column in claim order, unlinked claims included", () => {
    expect(model.question).toEqual({ id: "Q.md", title: "Q" });
    expect(model.columns.map((c) => [c.id, c.title])).toEqual([
      ["A.md", "A"],
      ["B.md", "B"],
      ["Z.md", "Z"],
    ]);
  });

  it("carries each claim's evidence balance in its column", () => {
    expect(model.columns.map((c) => [c.supporting, c.contradicting])).toEqual([
      // A: zed strong + weak + eval-old weak; zed moderate + eval strong.
      [5, 5],
      // B: alpha moderate + early weak; alpha weak.
      [3, 1],
      [0, 0],
    ]);
  });

  it("computes balances with the weight scale it is given", () => {
    const scale = ["weak", "moderate", "strong", "decisive"];
    const custom = matrixModel(indexOf(vault(), scale), "Q.md", { weights: scale })!;
    expect(custom.columns[0]).toMatchObject({ supporting: 5, contradicting: 5 });
    expect(custom.scaleSize).toBe(4);
    expect(model.scaleSize).toBe(3);
  });

  it("only has rows for sources linked to the question's claims", () => {
    expect(model.rows.map((r) => r.citekey)).not.toContain("other");
  });

  it("orders rows by year then citekey, missing years last, evaluations grouped last", () => {
    expect(model.rows.map((r) => [r.citekey, r.evaluation])).toEqual([
      ["early", false],
      ["alpha", false],
      ["zed", false],
      ["nodate", false],
      ["eval", true],
      ["eval-old", true],
    ]);
  });

  it("shows quality exactly as written, or a dash when missing", () => {
    expect(model.rows.map((r) => [r.id, r.quality])).toEqual([
      ["early.md", "medium"],
      ["alpha.md", "—"],
      ["zed.md", "high"],
      ["nodate.md", "low"],
      ["eval.md", "n/a"],
      ["eval-old.md", "—"],
    ]);
  });

  it("gives each row one cell per column, empty cells without chips", () => {
    const early = model.rows[0]!;
    expect(early.cells.map((c) => c.claim)).toEqual(["A.md", "B.md", "Z.md"]);
    expect(early.cells[0]!.chips).toEqual([]);
    expect(early.cells[2]!.chips).toEqual([]);
  });

  it("puts one chip per stance in the fixed order, related included", () => {
    const alpha = model.rows.find((r) => r.citekey === "alpha")!;
    expect(alpha.cells[1]!.chips.map((c) => c.stance)).toEqual([
      "supports",
      "contradicts",
      "qualifies",
      "related",
    ]);
  });

  it("gives single-link chips a weight position and multi-link chips a count without one", () => {
    const zed = model.rows.find((r) => r.citekey === "zed")!;
    expect(zed.cells[0]!.chips).toEqual([
      { stance: "supports", count: 2 },
      { stance: "contradicts", count: 1, weight: 2 },
    ]);
    const alpha = model.rows.find((r) => r.citekey === "alpha")!;
    expect(alpha.cells[1]!.chips).toEqual([
      { stance: "supports", count: 1, weight: 2 },
      { stance: "contradicts", count: 1, weight: 1 },
      { stance: "qualifies", count: 1, weight: 2 },
      { stance: "related", count: 1, weight: 1 },
    ]);
  });

  it("has no rows for a question whose claims have no evidence", () => {
    const empty = matrixModel(indexOf([n("Q", { type: "research-question" })]), "Q.md")!;
    expect(empty.columns).toEqual([]);
    expect(empty.rows).toEqual([]);
  });
});

describe("cell labels", () => {
  const model = matrixModel(indexOf(vault()), "Q.md")!;
  const row = (citekey: string) => model.rows.find((r) => r.citekey === citekey)!;

  it("names the source, the claim, and the stance and weight of a single link", () => {
    expect(row("early").cells[1]!.label).toBe("early × B: supports, weak");
  });

  it("lists every link of a multi-link cell in stance order, written order within a stance", () => {
    expect(row("zed").cells[0]!.label).toBe(
      "zed × A: supports, strong; supports, weak; contradicts, moderate",
    );
    expect(row("alpha").cells[1]!.label).toBe(
      "alpha × B: supports, moderate; contradicts, weak; qualifies, moderate; related, weak",
    );
  });

  it("says an empty cell has no evidence", () => {
    expect(row("early").cells[0]!.label).toBe("early × A: no evidence");
  });

  it("writes a weight the scale doesn't hold exactly as written", () => {
    // The index drops evidence links off its own scale, so this only arises when the matrix is given a
    // different scale from the index.
    const notes = [...vault(), source("odd", { year: 2001 }, [["Z", "supports", "Very Strong"]])];
    const index = indexOf(notes, ["weak", "moderate", "strong", "Very Strong"]);
    const odd = matrixModel(index, "Q.md")!.rows.find((r) => r.citekey === "odd")!;
    expect(odd.cells[2]!.label).toBe("odd × Z: supports, Very Strong");
  });
});

describe("matrixNeighbour", () => {
  // Rows: early, alpha, zed, nodate, eval, eval-old. Columns: A, B, Z.
  const model = matrixModel(indexOf(vault()), "Q.md")!;
  const at = (source: string, claim: string) => ({ source: `${source}.md`, claim: `${claim}.md` });

  it("moves to the adjacent cell in each direction from a middle cell", () => {
    expect(matrixNeighbour(model, at("zed", "B"), "up")).toEqual(at("alpha", "B"));
    expect(matrixNeighbour(model, at("zed", "B"), "down")).toEqual(at("nodate", "B"));
    expect(matrixNeighbour(model, at("zed", "B"), "left")).toEqual(at("zed", "A"));
    expect(matrixNeighbour(model, at("zed", "B"), "right")).toEqual(at("zed", "Z"));
  });

  it("stays put when moving off an edge", () => {
    expect(matrixNeighbour(model, at("early", "B"), "up")).toEqual(at("early", "B"));
    expect(matrixNeighbour(model, at("eval-old", "B"), "down")).toEqual(at("eval-old", "B"));
    expect(matrixNeighbour(model, at("zed", "A"), "left")).toEqual(at("zed", "A"));
    expect(matrixNeighbour(model, at("zed", "Z"), "right")).toEqual(at("zed", "Z"));
  });

  it("stays put moving outward from each corner and moves inward", () => {
    const corners: [
      string,
      string,
      MatrixDirection[],
      [MatrixDirection, ReturnType<typeof at>][],
    ][] = [
      [
        "early",
        "A",
        ["up", "left"],
        [
          ["down", at("alpha", "A")],
          ["right", at("early", "B")],
        ],
      ],
      [
        "early",
        "Z",
        ["up", "right"],
        [
          ["down", at("alpha", "Z")],
          ["left", at("early", "B")],
        ],
      ],
      [
        "eval-old",
        "A",
        ["down", "left"],
        [
          ["up", at("eval", "A")],
          ["right", at("eval-old", "B")],
        ],
      ],
      [
        "eval-old",
        "Z",
        ["down", "right"],
        [
          ["up", at("eval", "Z")],
          ["left", at("eval-old", "B")],
        ],
      ],
    ];
    for (const [src, claim, outward, inward] of corners) {
      for (const dir of outward) {
        expect(matrixNeighbour(model, at(src, claim), dir)).toEqual(at(src, claim));
      }
      for (const [dir, expected] of inward) {
        expect(matrixNeighbour(model, at(src, claim), dir)).toEqual(expected);
      }
    }
  });

  it("only moves sideways in a single-row matrix", () => {
    const single: MatrixModel = matrixModel(
      indexOf([
        n("Q", { type: "research-question" }),
        n("A", { type: "claim", questions: ["[[Q]]"] }),
        n("B", { type: "claim", questions: ["[[Q]]"] }),
        source("solo", {}, [["A", "supports", "weak"]]),
      ]),
      "Q.md",
    )!;
    expect(single.rows).toHaveLength(1);
    expect(matrixNeighbour(single, at("solo", "A"), "up")).toEqual(at("solo", "A"));
    expect(matrixNeighbour(single, at("solo", "A"), "down")).toEqual(at("solo", "A"));
    expect(matrixNeighbour(single, at("solo", "A"), "right")).toEqual(at("solo", "B"));
    expect(matrixNeighbour(single, at("solo", "B"), "left")).toEqual(at("solo", "A"));
  });

  it("only moves vertically in a single-column matrix", () => {
    const single: MatrixModel = matrixModel(
      indexOf([
        n("Q", { type: "research-question" }),
        n("A", { type: "claim", questions: ["[[Q]]"] }),
        source("one", { year: 2001 }, [["A", "supports", "weak"]]),
        source("two", { year: 2002 }, [["A", "contradicts", "weak"]]),
      ]),
      "Q.md",
    )!;
    expect(single.columns).toHaveLength(1);
    expect(matrixNeighbour(single, at("one", "A"), "left")).toEqual(at("one", "A"));
    expect(matrixNeighbour(single, at("one", "A"), "right")).toEqual(at("one", "A"));
    expect(matrixNeighbour(single, at("one", "A"), "down")).toEqual(at("two", "A"));
    expect(matrixNeighbour(single, at("two", "A"), "up")).toEqual(at("one", "A"));
  });

  it("returns undefined for a cell that isn't in the matrix", () => {
    expect(matrixNeighbour(model, at("other", "A"), "down")).toBeUndefined();
    expect(matrixNeighbour(model, at("zed", "X"), "down")).toBeUndefined();
  });
});
