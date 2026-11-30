/**
 * Checks the sample data in `test-vault/` (row 30): every note's frontmatter parses, every link
 * resolves, and the index sees the expected question, claims, sources and evidence.
 */
import { readdirSync, readFileSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { dashboardModel, ResearchIndex, trackerModel, type NoteInput } from "research-core";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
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
      return {
        id: relative(VAULT, join(VAULT, f)),
        basename: basename(f, ".md"),
        properties: fm ? (parseYaml(fm[1]!) as unknown) : undefined,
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

  it("has three sources, one of them an evaluation", () => {
    expect(index.sources().map((s) => s.sourceType)).toEqual(["preprint", "evaluation", "paper"]);
  });

  it("links contradicting and qualifying evidence to the recall claim", () => {
    const recall = byName.get("Sparse attention preserves long-range recall")!;
    expect(index.evidenceFor(recall).map((e) => [e.source.citekey, e.link.stance])).toEqual([
      ["chen2024", "qualifies"],
      ["eval-recall-64k", "contradicts"],
      ["lee2025", "contradicts"],
    ]);
  });

  it("knows the finding the root argument cites, and the root argument", () => {
    expect(index.finding("f-lee2025-k3x9")?.source.citekey).toBe("lee2025");
    const claim = byName.get("Sparse attention is unsuitable beyond 32k tokens")!;
    expect(index.rootArgumentsOf(claim).map((a) => a.id)).toHaveLength(1);
  });

  it("gives the question a dashboard with balances and thin-evidence directions", () => {
    const model = dashboardModel(index, index.questions()[0]!.id, { currentYear: 2026 })!;
    expect(model.stats).toBe("3 sources · 4 findings · 1 evaluation");
    expect(model.claims.map((c) => [c.title, c.supporting, c.contradicting, c.assessment])).toEqual(
      [
        ["Sparse attention halves compute at 64k tokens", 3, 0, "accepted"],
        ["Sparse attention is unsuitable beyond 32k tokens", 2, 0, "doubted"],
        ["Sparse attention preserves long-range recall", 0, 5, "unassessed"],
      ],
    );
    expect(model.directions.map((d) => d.text)).toEqual([
      "“Sparse attention halves compute at 64k tokens” rests on 1 source",
      "“Sparse attention is unsuitable beyond 32k tokens” rests on 1 source",
    ]);
  });

  it("lists the question and the unattached argument in the tracker", () => {
    const model = trackerModel(index);
    expect(model.questions.map((q) => q.detail)).toEqual(["open · 3 claims · 1 argument"]);
    expect(model.recent).toHaveLength(5);
    expect(model.unattached.map((a) => a.title)).toEqual(["Two arguments in one note"]);
  });
});
