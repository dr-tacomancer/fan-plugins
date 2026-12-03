/**
 * Tests for creating research notes: folder patterns, built-in templates and `.base` files.
 */
import { fillPlaceholders, parseNote } from "research-core";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import { BASE_FILES, BASES_MATRIX_VIEW } from "../src/bases";
import { resolveFolder, topicFromPath, vaultPath } from "../src/model/folders";
import { BUILT_IN_TEMPLATES } from "../src/model/templates";

describe("resolveFolder (row 18)", () => {
  it.each([
    ["Research Questions/{{topic}}/", "Sparse attention", "Research Questions/Sparse attention"],
    ["{{topic}}/Claims/", "Sparse attention", "Sparse attention/Claims"],
    ["Literature Notes/", "Sparse attention", "Literature Notes"],
    ["Research Questions/{{topic}}/", undefined, "Research Questions"],
    ["{{topic}}/Claims/", undefined, "Claims"],
    ["{{topic}}/Claims/", "  ", "Claims"],
    ["{{topic}}", undefined, ""],
    ["", "x", ""],
    ["/a//{{topic}}/b/", "t", "a/t/b"],
    ["{{topic}}/Claims", "/Sparse attention/", "Sparse attention/Claims"],
  ])("%j with topic %j → %j", (pattern, topic, expected) => {
    expect(resolveFolder(pattern, topic)).toBe(expected);
  });
});

describe("vaultPath", () => {
  it.each([
    ["Research", "Claims.base", "Research/Claims.base"],
    ["", "Claims.base", "Claims.base"],
  ])("%j + %j → %j", (folder, file, expected) => {
    expect(vaultPath(folder, file)).toBe(expected);
  });
});

describe("topicFromPath (row 18)", () => {
  const Q = "Research Questions/{{topic}}/";
  it.each([
    [Q, "Research Questions/Sparse attention/Q-03.md", "Sparse attention"],
    [Q, "Research Questions/Q-03.md", undefined],
    [Q, "Elsewhere/Sparse attention/Q-03.md", undefined],
    [Q, "Research Questions/a/b/Q-03.md", undefined],
    ["{{topic}}/Questions", "Sparse attention/Questions/Q.md", "Sparse attention"],
    ["Questions/", "Questions/Q.md", undefined],
    ["Q (draft)/{{topic}}", "Q (draft)/T/Q.md", "T"],
  ])("pattern %j, path %j → %j", (pattern, path, expected) => {
    expect(topicFromPath(pattern, path)).toBe(expected);
  });
});

describe("built-in templates (row 15)", () => {
  const values = { title: "Recall drops", date: "2026-11-30", claim: "[[Some claim]]" };

  it.each(Object.keys(BUILT_IN_TEMPLATES) as (keyof typeof BUILT_IN_TEMPLATES)[])(
    "%s has frontmatter the model reads without problems, and a title heading",
    (kind) => {
      const text = fillPlaceholders(BUILT_IN_TEMPLATES[kind], values);
      const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text);
      expect(m).not.toBeNull();
      const parsed = parseNote("n.md", parseYaml(m![1]!), { basename: "n" });
      expect(parsed.note?.kind).toBe(kind);
      expect(parsed.problems).toEqual([]);
      expect(m![2]).toMatch(/^# Recall drops\n/);
      expect(text).not.toMatch(/\{\{/);
    },
  );

  it("starts a claim unassessed, with no questions", () => {
    const yaml = /^---\n([\s\S]*?)\n---/.exec(
      fillPlaceholders(BUILT_IN_TEMPLATES.claim, values),
    )![1]!;
    expect(parseYaml(yaml)).toEqual({ type: "claim", questions: [], assessment: "unassessed" });
  });

  it("starts a source with its flat properties and empty findings and evidence lists", () => {
    const yaml = /^---\n([\s\S]*?)\n---/.exec(
      fillPlaceholders(BUILT_IN_TEMPLATES.source, values),
    )![1]!;
    const props = parseYaml(yaml) as Record<string, unknown>;
    expect(props).toMatchObject({ type: "source", findings: [], evidence: [] });
    // The flat properties of §4.1 are present (empty) so the Properties panel offers them.
    expect(Object.keys(props)).toEqual(
      expect.arrayContaining(["source-type", "authors", "year", "doi", "quality"]),
    );
  });

  it("links an argument to its claim and starts it unreviewed", () => {
    const yaml = /^---\n([\s\S]*?)\n---/.exec(
      fillPlaceholders(BUILT_IN_TEMPLATES.argument, values),
    )![1]!;
    expect(parseYaml(yaml)).toEqual({
      type: "argument",
      claim: "[[Some claim]]",
      "fan-verdict": "unreviewed",
    });
  });
});

/** The parts of a `.base` file the tests read. */
interface BaseFile {
  /** Filters; these files use one `and` list of expressions. */
  filters: Record<"and", string[]>;
  /** The views. */
  views: BaseView[];
}

/** One view of a `.base` file. */
interface BaseView {
  /** The view type, such as `table`. */
  type: string;
  /** The view's name. */
  name: string;
  /** Columns, in order. */
  order: string[];
}

describe(".base files (row 25)", () => {
  /** Note properties that hold nested lists, which Bases can't query (ADR-0004). */
  const NESTED = ["note.findings", "note.evidence"];

  it("has one file each for questions, claims and sources, and the evidence matrix", () => {
    expect(Object.keys(BASE_FILES).sort()).toEqual([
      "Claims.base",
      "Evidence matrix.base",
      "Research questions.base",
      "Sources.base",
    ]);
  });

  it.each([
    ["Research questions.base", "research-question"],
    ["Claims.base", "claim"],
    ["Sources.base", "source"],
  ])("%s filters on type %s and shows only flat properties", (name, type) => {
    const base = parseYaml(BASE_FILES[name]!) as BaseFile;
    expect(base.filters.and).toEqual([`note.type == "${type}"`]);
    expect(base.views).toHaveLength(1);
    expect(base.views[0]!.type).toBe("table");
    expect(base.views[0]!.order[0]).toBe("file.name");
    expect(base.views[0]!.order.filter((p) => NESTED.includes(p))).toEqual([]);
  });

  it("shows sources in the evidence matrix view, naming the embedding note, unsorted", () => {
    expect(parseYaml(BASE_FILES["Evidence matrix.base"]!)).toEqual({
      filters: { and: ['note.type == "source"'] },
      views: [
        {
          type: BASES_MATRIX_VIEW,
          name: "Evidence matrix",
          // Obsidian doesn't apply an option's default, so the file has to store the formula.
          hostNote: "this.file.path",
        },
      ],
    });
  });

  it("shows a claim's questions and assessment", () => {
    const base = parseYaml(BASE_FILES["Claims.base"]!) as BaseFile;
    expect(base.views[0]!.order).toEqual(["file.name", "note.assessment", "note.questions"]);
  });
});
