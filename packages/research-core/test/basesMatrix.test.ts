/**
 * Tests for the host-neutral model of the Bases view of the evidence matrix: which question it
 * shows, which of the Base's results become rows, their order and groups, and its messages.
 */
import { describe, expect, it } from "vitest";
import { basesMatrixModel, type BasesMatrixInput, type BasesMatrixModel } from "../src/basesMatrix";
import { matrixModel } from "../src/matrix";
import { indexOf, n, source, vault } from "./matrixVault";

const index = indexOf(vault());

/**
 * Build the Bases view's model from the shared vault, with no pick, no grouping, no sort and
 * question Q as the embedding note.
 *
 * @param input - The inputs to change.
 * @returns The model.
 */
const build = (input: Partial<BasesMatrixInput> = {}) =>
  basesMatrixModel(index, {
    embeddingNote: "Q.md",
    groups: [],
    grouped: false,
    sorted: false,
    ...input,
  });

describe("basesMatrixModel: choosing the question", () => {
  const NONE = {
    kind: "message",
    message: "No research question: embed this Base in one, or pick one in the view options.",
  };

  it("uses the embedding note when no question is picked", () => {
    expect(build()).toMatchObject({ kind: "matrix", matrix: { question: { id: "Q.md" } } });
  });

  it("prefers the picked question to the embedding note", () => {
    expect(build({ pickedQuestion: "Q2.md" })).toMatchObject({
      matrix: { question: { id: "Q2.md" } },
    });
  });

  it("treats an empty pick as no pick", () => {
    expect(build({ pickedQuestion: "" })).toMatchObject({
      matrix: { question: { id: "Q.md" } },
    });
  });

  it.each(["missing.md", "A.md", "Q2", "[[Q2]]"])(
    "names a pick that is not a research question's path (%s) and does not fall back",
    (pickedQuestion) => {
      expect(build({ pickedQuestion })).toEqual({
        kind: "message",
        message: `The question set in the view options (${pickedQuestion}) is not a research question.`,
      });
    },
  );

  it.each([undefined, "A.md", "null"])(
    "says there is no question when the embedding note is %s",
    (embeddingNote) => {
      expect(
        basesMatrixModel(index, {
          ...(embeddingNote === undefined ? {} : { embeddingNote }),
          groups: [],
          grouped: false,
          sorted: false,
        }),
      ).toEqual(NONE);
    },
  );
});

/**
 * Narrow a model to the matrix form, failing the test when it is a message.
 *
 * @param model - The model.
 * @returns The model.
 */
function shown(model: BasesMatrixModel) {
  if (model.kind !== "matrix") throw new Error(model.message);
  return model;
}

/**
 * The model for an ungrouped list of results.
 *
 * @param notes - The note ids, in the Base's order.
 * @param input - Other inputs to change.
 * @returns The matrix model.
 */
const over = (notes: string[], input: Partial<BasesMatrixInput> = {}) =>
  shown(build({ groups: [{ notes }], ...input }));

/**
 * A model's rows, in the order its groups draw them.
 *
 * @param model - The matrix model.
 * @returns The rows.
 */
const rowsOf = (model: ReturnType<typeof shown>) => model.groups.flatMap((g) => g.rows);

/** Every source in the shared vault linked to Q, in the tab's order. */
const LINKED = ["early.md", "alpha.md", "zed.md", "nodate.md", "eval.md", "eval-old.md"];

describe("basesMatrixModel: rows, counts and balances", () => {
  const full = matrixModel(index, "Q.md")!;

  it("holds the rows in its groups alone", () => {
    expect(over(["zed.md"]).matrix).not.toHaveProperty("rows");
  });

  it("has rows only for linked sources among the results", () => {
    const model = over(["other.md", "zed.md", "A.md", "gone.md", "early.md"]);
    expect(rowsOf(model).map((r) => r.id)).toEqual(["early.md", "zed.md"]);
    expect(model.countLine).toBe("2 of 6 sources shown");
    expect(model.emptyMessage).toBeUndefined();
  });

  it("counts a source listed twice once", () => {
    const model = shown(
      build({
        grouped: true,
        groups: [
          { value: "x", notes: ["zed.md", "zed.md"] },
          { value: "y", notes: ["zed.md"] },
        ],
      }),
    );
    expect(rowsOf(model).map((r) => r.id)).toEqual(["zed.md"]);
    expect(model.countLine).toBe("1 of 6 sources shown");
  });

  it("keeps the tab's columns, balances and cells however the results are filtered", () => {
    const model = over(["zed.md"]);
    expect(model.matrix.columns).toEqual(full.columns);
    expect(rowsOf(model)).toEqual(full.rows.filter((r) => r.id === "zed.md"));
  });

  it("uses the weight scale it is given", () => {
    const weights = ["weak", "moderate", "strong", "decisive"];
    const custom = indexOf(vault(), weights);
    const model = shown(
      basesMatrixModel(custom, {
        embeddingNote: "Q.md",
        groups: [{ notes: LINKED }],
        grouped: false,
        sorted: false,
        weights,
      }),
    );
    expect({ ...model.matrix, rows: rowsOf(model) }).toEqual(
      matrixModel(custom, "Q.md", { weights }),
    );
  });

  it("shows only a message, with the columns kept, when no linked source is in the results", () => {
    const model = over(["other.md"]);
    expect(rowsOf(model)).toEqual([]);
    expect(model.matrix.columns).toEqual(full.columns);
    expect(model.countLine).toBeUndefined();
    expect(model.emptyMessage).toBe("None of the 6 linked sources are in this Base's results.");
  });

  it("uses singular wording for one linked source", () => {
    const one = indexOf([
      n("Q", { type: "research-question" }),
      n("A", { type: "claim", questions: ["[[Q]]"] }),
      source("solo", {}, [["A", "supports", "weak"]]),
    ]);
    const input = { embeddingNote: "Q.md", grouped: false, sorted: false };
    expect(
      shown(basesMatrixModel(one, { ...input, groups: [{ notes: ["solo.md"] }] })).countLine,
    ).toBe("1 of 1 source shown");
    expect(shown(basesMatrixModel(one, { ...input, groups: [] })).emptyMessage).toBe(
      "The 1 linked source is not in this Base's results.",
    );
  });

  it.each([
    ["no claims", [], "No claims serve this question yet."],
    [
      "no linked sources",
      [n("A", { type: "claim", questions: ["[[Q]]"] })],
      "No source has an evidence link to these claims yet.",
    ],
  ])("shows the tab's message and no count for a question with %s", (_, claims, message) => {
    const empty = indexOf([n("Q", { type: "research-question" }), ...claims]);
    const model = shown(
      basesMatrixModel(empty, { embeddingNote: "Q.md", groups: [], grouped: false, sorted: false }),
    );
    expect(model.emptyMessage).toBe(message);
    expect(model.countLine).toBeUndefined();
  });
});

/**
 * A model's groups as headings and source ids.
 *
 * @param model - The matrix model.
 * @returns One `[heading, ids]` pair per group.
 */
const sections = (model: ReturnType<typeof shown>) =>
  model.groups.map((g) => [g.heading, g.rows.map((r) => r.id)]);

describe("basesMatrixModel: order and groups", () => {
  const SCRAMBLED = ["eval.md", "zed.md", "nodate.md", "early.md", "eval-old.md", "alpha.md"];

  it("uses the tab's order when no sort is set", () => {
    const model = over(SCRAMBLED);
    expect(rowsOf(model).map((r) => r.id)).toEqual(LINKED);
    expect(sections(model)).toEqual([[undefined, LINKED]]);
  });

  it("uses the Base's order when a sort is set, evaluations included", () => {
    const model = over(SCRAMBLED, { sorted: true });
    expect(rowsOf(model).map((r) => r.id)).toEqual(SCRAMBLED);
    expect(sections(model)).toEqual([[undefined, SCRAMBLED]]);
  });

  const GROUPS = [
    { value: "evaluation", notes: ["eval-old.md", "eval.md"] },
    { value: "blog", notes: ["other.md"] },
    { notes: ["zed.md", "early.md", "A.md"] },
  ];

  it("keeps the Base's group order, with headings counting the rows shown", () => {
    const model = shown(build({ grouped: true, groups: GROUPS }));
    expect(sections(model)).toEqual([
      ["evaluation (2)", ["eval.md", "eval-old.md"]],
      ["None (2)", ["early.md", "zed.md"]],
    ]);
    expect(model.countLine).toBe("4 of 6 sources shown");
  });

  it("keeps the Base's order inside groups when a sort is set", () => {
    expect(sections(shown(build({ grouped: true, groups: GROUPS, sorted: true })))).toEqual([
      ["evaluation (2)", ["eval-old.md", "eval.md"]],
      ["None (2)", ["zed.md", "early.md"]],
    ]);
  });

  it("heads a single group that has a value", () => {
    const model = shown(
      build({ grouped: true, groups: [{ value: "evaluation", notes: ["eval.md"] }] }),
    );
    expect(sections(model)).toEqual([["evaluation (1)", ["eval.md"]]]);
  });

  it("still heads the one group left after hiding groups with no linked source", () => {
    const model = shown(
      build({
        grouped: true,
        groups: [{ value: "blog", notes: ["other.md"] }, { notes: ["zed.md"] }],
      }),
    );
    expect(sections(model)).toEqual([["None (1)", ["zed.md"]]]);
  });

  it("heads a grouped view whose only group has no value", () => {
    const model = shown(build({ grouped: true, groups: [{ notes: ["zed.md", "early.md"] }] }));
    expect(sections(model)).toEqual([["None (2)", ["early.md", "zed.md"]]]);
  });

  it("has no groups when no row is shown", () => {
    expect(over(["other.md"]).groups).toEqual([]);
  });
});
