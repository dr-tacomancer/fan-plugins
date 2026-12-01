/**
 * Checks the sample data in `test-vault/` (row 30): every note's frontmatter parses, every link
 * resolves, and the index sees the expected question, claims, sources, evidence and argument
 * tree (M5 row 38: the tree of mockup 3).
 */
import { readdirSync, readFileSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { parse } from "fan-core";
import {
  cellDetailModel,
  dashboardModel,
  matrixModel,
  ResearchIndex,
  timelineModel,
  trackerModel,
  type NoteInput,
} from "research-core";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import { firstFanText } from "../src/fan/fences";
import { wikilinkTarget } from "../src/model/text";

/** The test vault's root folder. */
const VAULT = join(__dirname, "..", "..", "..", "test-vault");

/**
 * Every Markdown note of the vault, outside `.obsidian/`, as index input.
 *
 * @returns The notes with vault-relative paths as ids.
 */
function vaultNotes(): NoteInput[] {
  return readdirSync(VAULT, { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".md") && !f.startsWith(".obsidian"))
    .map((f) => {
      const text = readFileSync(join(VAULT, f), "utf8");
      const fm = /^---\n([\s\S]*?)\n---/.exec(text);
      const fan = firstFanText(text);
      return {
        id: relative(VAULT, join(VAULT, f)),
        basename: basename(f, ".md"),
        properties: fm ? (parseYaml(fm[1]!) as unknown) : undefined,
        ...(fan === undefined ? {} : { fan }),
      };
    });
}

describe("test-vault sample data", () => {
  const notes = vaultNotes();
  const byName = new Map(notes.map((n) => [n.basename, n.id]));
  const index = new ResearchIndex({
    // Note names are unique in the sample vault, so resolving by name matches Obsidian.
    resolve: (link) => byName.get(wikilinkTarget(link) ?? "") ?? null,
  });
  index.load(notes);

  it("has no problems", () => {
    expect(index.problems()).toEqual([]);
  });

  it("has one question with three claims", () => {
    const [question, ...others] = index.questions();
    expect(others).toEqual([]);
    expect(index.claimsOf(question!.id)).toHaveLength(3);
  });

  it("has ten sources, two of them evaluations", () => {
    expect(index.sources().map((s) => [s.citekey, s.sourceType])).toEqual([
      ["brandt2020", "paper"],
      ["chen2024", "preprint"],
      ["eval-compute-2021", "evaluation"],
      ["eval-recall-64k", "evaluation"],
      ["kim-blog", "blog"],
      ["lee2025", "paper"],
      ["okafor2021", "preprint"],
      ["park2023", "paper"],
      ["wu2026", "preprint"],
      ["zhao2019", "paper"],
    ]);
  });

  it("links evidence of every stance to the recall claim", () => {
    const recall = byName.get("Sparse attention preserves long-range recall")!;
    expect(index.evidenceFor(recall).map((e) => [e.source.citekey, e.link.stance])).toEqual([
      ["brandt2020", "supports"],
      ["chen2024", "qualifies"],
      ["eval-recall-64k", "contradicts"],
      ["kim-blog", "related"],
      ["lee2025", "contradicts"],
      ["okafor2021", "supports"],
      ["okafor2021", "qualifies"],
      ["park2023", "supports"],
      ["zhao2019", "supports"],
    ]);
  });

  it("knows the finding the root argument cites, and the root argument", () => {
    expect(index.finding("f-lee2025-k3x9")?.source.citekey).toBe("lee2025");
    const claim = byName.get("Sparse attention is unsuitable beyond 32k tokens")!;
    expect(index.rootArgumentsOf(claim).map((a) => a.id)).toHaveLength(1);
  });

  it("gives the question a dashboard with balances, thin evidence and an evaluation disagreement", () => {
    const model = dashboardModel(index, index.questions()[0]!.id, { currentYear: 2026 })!;
    expect(model.stats).toBe("10 sources · 16 findings · 2 evaluations");
    expect(model.claims.map((c) => [c.title, c.supporting, c.contradicting, c.assessment])).toEqual(
      [
        ["Sparse attention halves compute at 64k tokens", 9, 1, "accepted"],
        ["Sparse attention is unsuitable beyond 32k tokens", 7, 0, "doubted"],
        ["Sparse attention preserves long-range recall", 8, 5, "unassessed"],
      ],
    );
    expect(model.directions.map((d) => d.text)).toEqual([
      "Open defeater {D1} in “C1 – sparse attention unsuitable”: Retrofitted <sparse attention> with retraining preserves recall",
      "Bare premise {P2} in “C1 – sparse attention unsuitable”: Compute savings do not offset the accuracy loss for retrieval",
      "“Sparse attention is unsuitable beyond 32k tokens” rests on 2 sources",
      "eval-compute-2021 disagrees with 1 published finding on “Sparse attention halves compute at 64k tokens”",
      "eval-recall-64k disagrees with 4 published findings on “Sparse attention preserves long-range recall”",
    ]);
  });

  it("builds the question's evidence matrix: sources by year, the evaluation last", () => {
    const model = matrixModel(index, index.questions()[0]!.id)!;
    expect(model.columns.map((c) => [c.title, c.supporting, c.contradicting])).toEqual([
      ["Sparse attention halves compute at 64k tokens", 9, 1],
      ["Sparse attention is unsuitable beyond 32k tokens", 7, 0],
      ["Sparse attention preserves long-range recall", 8, 5],
    ]);
    expect(model.rows.map((r) => [r.citekey, r.quality, r.evaluation])).toEqual([
      ["zhao2019", "medium", false],
      ["brandt2020", "high", false],
      ["okafor2021", "medium", false],
      ["park2023", "high", false],
      ["chen2024", "medium", false],
      ["lee2025", "high", false],
      ["wu2026", "—", false],
      ["kim-blog", "low", false],
      ["eval-compute-2021", "—", true],
      ["eval-recall-64k", "—", true],
    ]);
    const wu = model.rows.find((r) => r.citekey === "wu2026")!;
    expect(wu.cells.map((c) => c.chips)).toEqual([
      [{ stance: "contradicts", count: 1, weight: 1 }],
      [{ stance: "supports", count: 2 }],
      [],
    ]);
  });

  it("builds every matrix cell's detail, with the arguments citing each finding", () => {
    const question = index.questions()[0]!.id;
    const model = matrixModel(index, question)!;
    for (const row of model.rows) {
      for (const cell of row.cells) {
        const detail = cellDetailModel(index, question, row.id, cell.claim);
        const links = cell.chips.reduce((sum, chip) => sum + chip.count, 0);
        expect(detail?.evidenceLinks, `${row.citekey} × ${cell.claim}`).toHaveLength(links);
      }
    }
    const lee = model.rows.find((r) => r.citekey === "lee2025")!;
    const cited = lee.cells
      .flatMap((c) => cellDetailModel(index, question, lee.id, c.claim)!.evidenceLinks)
      .find((l) => l.finding.id === "f-lee2025-k3x9")!;
    expect(cited.finding.locator).toBe("p. 7, Table 3");
    expect(cited.citingArguments.map((c) => [c.title, c.role, c.conclusion])).toEqual([
      ["P1 – recall degrades", "premise", "P1"],
      ["Two arguments in one note", "premise", expect.anything()],
    ]);
  });

  it("builds a timeline for each of the question's claims, one dot per evidence link", () => {
    const model = matrixModel(index, index.questions()[0]!.id)!;
    for (const column of model.columns) {
      const timeline = timelineModel(index, column.id, { currentYear: 2026 })!;
      const dots = timeline.years.reduce((sum, y) => sum + y.dots.length, 0);
      expect(dots + timeline.undatedSources, column.title).toBeGreaterThan(0);
      expect(timeline.caption.links, column.title).toBe(dots);
      expect(timeline.years.at(-1)?.year, column.title).toBeGreaterThanOrEqual(2026);
    }
    const captions = model.columns.map(
      (c) => timelineModel(index, c.id, { currentYear: 2026 })!.caption.text,
    );
    expect(captions).toEqual([
      "5 links · 2020–2026 · first contradicting link 2026",
      "4 links · 2023–2026",
      "8 links · 2019–2026 · first contradicting link 2025",
    ]);
  });

  it("lists the question and the unattached argument in the tracker", () => {
    const model = trackerModel(index);
    expect(model.questions.map((q) => q.detail)).toEqual(["open · 3 claims · 1 argument"]);
    expect(model.recent).toHaveLength(5);
    expect(model.unattached.map((a) => a.title)).toEqual(["Two arguments in one note"]);
  });

  const C1 = byName.get("C1 – sparse attention unsuitable")!;

  it("builds the argument tree of mockup 3: P1 developed, P2 bare, D1 open, D2 addressed", () => {
    const root = index.argumentTree(C1)!.root;
    expect(root.premises.map((p) => [p.chunk.label, p.status])).toEqual([
      ["P1", "developed"],
      ["P2", "bare"],
    ]);
    expect(root.defeaters.map((d) => [d.chunk.label, d.status])).toEqual([
      ["D1", "open"],
      ["D2", "addressed"],
    ]);
  });

  it("finds no link problems in the child notes, and the title hint on the root", () => {
    const checked = (name: string) => {
      const id = byName.get(name)!;
      const scope = index.scopeOf(id);
      const doc = parse(index.fanOf(id)!.text, {
        externalLabels: scope.labels,
        externalBindings: scope.bindings,
      });
      return [...doc.diagnostics, ...index.checkArgument(id, doc)].map((d) => d.code);
    };
    expect(checked("P1 – recall degrades")).toEqual([]);
    expect(checked("D2 – drop on real workloads")).toEqual([]);
    expect(checked("C1 – sparse attention unsuitable")).toEqual(["FAN-5", "FAN-link"]);
  });
});
