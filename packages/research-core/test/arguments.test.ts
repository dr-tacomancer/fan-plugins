/**
 * Tests for argument notes in the index: FAN text, the parent chain, cross-note trees with
 * premise and defeater status, inherited scope, and the `FAN-link` and finding diagnostics
 * (`docs/implementation-plan.md` §3.3, §3.4, §4.2, §4.4).
 */
import { applyEdit, parse } from "fan-core";
import { describe, expect, it, vi } from "vitest";
import {
  CHILD_FAN,
  CLAIM,
  ROOT_FAN,
  argumentVault,
  load,
  makeIndex,
  n,
  withNotes,
} from "./argumentVault";

describe("FAN text in the index", () => {
  it("keeps the FAN of argument notes only", () => {
    const index = load(
      withNotes(argumentVault(), n(CLAIM, { type: "claim", questions: ["[[Q]]"] }, ROOT_FAN)),
    );
    expect(index.fanOf("Root.md")?.arguments).toHaveLength(1);
    expect(index.fanOf(`${CLAIM}.md`)).toBeUndefined();
    expect(index.fanOf("Q.md")).toBeUndefined();
  });

  it("emits question-updated when an argument's text in the question's tree changes", () => {
    const vault = argumentVault();
    const timer = { set: vi.fn(() => 1), clear: vi.fn() };
    // A manual timer, so each flush() is explicit.
    const manual = makeIndex(new Set(vault.map((x) => x.id)), { timer });
    manual.load(vault);
    const updated = vi.fn();
    const any = vi.fn();
    manual.on("question-updated:Q.md", updated);
    manual.on("index-updated", any);

    manual.upsert(n("Child", { type: "argument", parent: "[[Root]]", supports: "P1" }, CHILD_FAN));
    manual.flush();
    expect(any).toHaveBeenCalledTimes(1);
    expect(updated).not.toHaveBeenCalled();

    manual.upsert(
      n("Child", { type: "argument", parent: "[[Root]]", supports: "P1" }, `${CHILD_FAN}  More\n`),
    );
    manual.flush();
    expect(updated).toHaveBeenCalledTimes(1);
  });
});

describe("parent chain", () => {
  it("finds children by reverse lookup on parent, ordered by id", () => {
    const index = load();
    expect(index.childrenOf("Root.md").map((a) => a.id)).toEqual(["Child.md", "Counter.md"]);
    expect(index.parentOf("Child.md")).toBe("Root.md");
    expect(index.parentOf("Root.md")).toBeUndefined();
  });

  it("follows a renamed parent", () => {
    const vault = argumentVault().filter((x) => x.id !== "Root.md");
    const renamed = n("Root2", { type: "argument", claim: `[[${CLAIM}]]` }, ROOT_FAN);
    const child = n("Child", { type: "argument", parent: "[[Root2]]", supports: "P1" }, CHILD_FAN);
    const index = load(withNotes([...vault, renamed], child));
    expect(index.childrenOf("Root2.md").map((a) => a.id)).toEqual(["Child.md"]);
  });

  it("finds the root of a child, and nothing for a cycle or a broken parent", () => {
    const index = load(
      withNotes(
        argumentVault(),
        n("X", { type: "argument", parent: "[[Y]]", supports: "P1" }, CHILD_FAN),
        n("Y", { type: "argument", parent: "[[X]]", supports: "P1" }, CHILD_FAN),
        n("Z", { type: "argument", parent: "[[Missing]]", supports: "P1" }, CHILD_FAN),
      ),
    );
    expect(index.rootOf("Child.md")).toBe("Root.md");
    expect(index.rootOf("Root.md")).toBe("Root.md");
    expect(index.rootOf("X.md")).toBeUndefined();
    expect(index.rootOf("Z.md")).toBeUndefined();
  });

  it("gives a child the labels and bindings of its ancestors", () => {
    const scope = load().scopeOf("Child.md");
    expect(scope.labels).toEqual(
      expect.arrayContaining(["C1", "P1", "P2", "D1", "D2", "f-nair-dddd"]),
    );
    expect(scope.bindings).toEqual([
      { term: "long context", value: "inputs exceeding 32k tokens" },
    ]);
    expect(load().scopeOf("Root.md")).toEqual({ labels: [], bindings: [] });
  });
});

describe("argumentTree", () => {
  it("builds the tree across notes with premise and defeater status", () => {
    const tree = load().argumentTree("Root.md")!;
    const root = tree.root;
    expect(root.premises.map((p) => [p.chunk.label, p.status])).toEqual([
      ["P1", "developed"],
      ["P2", "bare"],
    ]);
    expect(root.defeaters.map((d) => [d.chunk.label, d.status])).toEqual([
      ["D1", "open"],
      ["D2", "addressed"],
      ["f-nair-dddd", "open"],
    ]);
    const child = root.premises[0]!.children[0]!;
    expect(tree.noteOf(child.argument)).toBe("Child.md");
    expect(tree.noteOf(root.defeaters[1]!.counters[0]!.argument)).toBe("Counter.md");
    expect(tree.noteOf(root.argument)).toBe("Root.md");
    expect(root.totals).toEqual({ barePremises: 2, openDefeaters: 2 });
  });

  it("ends a parent cycle instead of looping", () => {
    const index = load(
      withNotes(
        argumentVault(),
        n(
          "Root",
          { type: "argument", claim: `[[${CLAIM}]]`, parent: "[[Child]]", supports: "P1" },
          ROOT_FAN,
        ),
      ),
    );
    const tree = index.argumentTree("Root.md")!;
    expect(tree.root.premises[0]!.children).toHaveLength(1);
    expect(tree.root.premises[0]!.children[0]!.premises[1]!.children).toEqual([]);
  });

  it("returns undefined for a note that isn't a parsed argument", () => {
    expect(load().argumentTree("Q.md")).toBeUndefined();
    expect(load().argumentTree("missing.md")).toBeUndefined();
  });
});

/**
 * Check a note's text the way an editor host would: parse it with the note's scope, then ask the
 * index for the diagnostics that need the vault.
 *
 * @param index - The index.
 * @param id - The note.
 * @param text - Its live FAN text.
 * @returns The index's diagnostics.
 */
function check(index: ReturnType<typeof load>, id: string, text: string) {
  const scope = index.scopeOf(id);
  const doc = parse(text, { externalLabels: scope.labels, externalBindings: scope.bindings });
  return { doc, diagnostics: index.checkArgument(id, doc) };
}

describe("checkArgument", () => {
  it("finds nothing wrong in the sample tree", () => {
    const index = load();
    for (const id of ["Root.md", "Child.md", "Counter.md"]) {
      const { doc, diagnostics } = check(index, id, index.fanOf(id)!.text);
      expect(doc.diagnostics).toEqual([]);
      expect(diagnostics).toEqual([]);
    }
  });

  it("is an error for an argument with both claim and parent, placed on the conclusion", () => {
    const index = load(
      withNotes(
        argumentVault(),
        n(
          "Child",
          { type: "argument", parent: "[[Root]]", supports: "P1", claim: `[[${CLAIM}]]` },
          CHILD_FAN,
        ),
      ),
    );
    const { doc, diagnostics } = check(index, "Child.md", CHILD_FAN);
    expect(diagnostics).toEqual([
      expect.objectContaining({
        code: "FAN-link",
        severity: "error",
        span: doc.arguments[0]!.conclusion!.span,
      }),
    ]);
  });

  it("warns that an argument with neither claim nor parent is unattached", () => {
    const index = load(withNotes(argumentVault(), n("Loose", { type: "argument" }, CHILD_FAN)));
    const { diagnostics } = check(index, "Loose.md", CHILD_FAN);
    expect(diagnostics).toEqual([
      expect.objectContaining({
        code: "FAN-link",
        severity: "warning",
        message: expect.stringContaining("unattached"),
      }),
    ]);
  });

  it("places a diagnostic on the first chunk when there is no conclusion, else at 0", () => {
    const index = load(withNotes(argumentVault(), n("Loose", { type: "argument" })));
    const text = "is justified by these premises\n    B\n";
    const { doc, diagnostics } = check(index, "Loose.md", text);
    expect(diagnostics[0]?.span).toEqual(doc.blocks[0]!.chunks[0]!.span);
    expect(check(index, "Loose.md", "").diagnostics[0]?.span).toEqual({ start: 0, end: 0 });
  });

  it("warns when a supporting child's conclusion doesn't refer to the label it supports", () => {
    const index = load();
    const other = CHILD_FAN.replace("{P1}\nis", "{P2}\nis");
    expect(check(index, "Child.md", other).diagnostics).toEqual([
      expect.objectContaining({
        code: "FAN-link",
        severity: "warning",
        message: expect.stringContaining("{P1}"),
      }),
    ]);
    const plain = CHILD_FAN.replace("    {P1}\nis", "    Recall degrades\nis");
    expect(check(index, "Child.md", plain).diagnostics).toEqual([
      expect.objectContaining({ code: "FAN-link", severity: "warning" }),
    ]);
  });

  it("warns when supports or addresses names a label the parent doesn't have, or neither is set", () => {
    const vault = withNotes(
      argumentVault(),
      n(
        "Child",
        { type: "argument", parent: "[[Root]]", supports: "P9" },
        CHILD_FAN.replace("{P1}\nis", "{P9}\nis"),
      ),
      n(
        "Counter",
        { type: "argument", parent: "[[Root]]", addresses: "D9" },
        "% addresses {D9}\nbelieving\n    X\nis justified by these premises\n    Y\n",
      ),
      n(
        "Orphan",
        { type: "argument", parent: "[[Root]]" },
        "believing\n    X\nis justified by these premises\n    Y\n",
      ),
    );
    const index = load(vault);
    const messages = (id: string) =>
      check(index, id, index.fanOf(id)!.text)
        .diagnostics.filter((d) => d.code === "FAN-link")
        .map((d) => d.message);
    expect(messages("Child.md")).toEqual([expect.stringContaining("no premise {P9}")]);
    expect(messages("Counter.md")).toEqual([expect.stringContaining("no defeater {D9}")]);
    expect(messages("Orphan.md")).toEqual([
      expect.stringContaining("neither supports nor addresses"),
    ]);
  });

  it("hints when a root's conclusion differs from its claim's title, with a sync fix", () => {
    const index = load();
    const text = ROOT_FAN.replace("for <long context> {C1}", "for very long inputs {C1}");
    const { diagnostics } = check(index, "Root.md", text);
    expect(diagnostics).toEqual([expect.objectContaining({ code: "FAN-link", severity: "hint" })]);
    const fixed = applyEdit(text, diagnostics[0]!.fix!.edit);
    expect(fixed).toContain(`believing\n    ${CLAIM} {C1}\n`);
    expect(diagnostics[0]!.fix!.label).toMatch(/sync/i);
  });

  it("ignores term marks, case, whitespace and a final period when comparing to the title", () => {
    const index = load();
    const text = ROOT_FAN.replace(
      "Sparse attention is unsuitable for <long context> {C1}",
      "/Sparse   attention/ is UNSUITABLE for <long context>. {C1}",
    );
    expect(check(index, "Root.md", text).diagnostics).toEqual([]);
  });

  it("warns about a finding label no source lists", () => {
    const index = load();
    const text = CHILD_FAN.replace("f-lee-aaaa", "f-gone-zzzz");
    const { doc, diagnostics } = check(index, "Child.md", text);
    expect(diagnostics).toEqual([
      expect.objectContaining({
        code: "FAN-ref",
        severity: "warning",
        message: expect.stringContaining("f-gone-zzzz"),
        span: doc.arguments[0]!.premises[0]!.span,
      }),
    ]);
  });

  it("hints when a finding's text has changed, with an update fix", () => {
    const index = load();
    const text = CHILD_FAN.replace(
      "Lee & Park observe a recall drop",
      "Lee & Park saw recall fall",
    );
    const { diagnostics } = check(index, "Child.md", text);
    expect(diagnostics).toEqual([expect.objectContaining({ code: "FAN-ref", severity: "hint" })]);
    expect(applyEdit(text, diagnostics[0]!.fix!.edit)).toBe(CHILD_FAN);
  });

  it("returns nothing for a note that isn't an argument", () => {
    expect(load().checkArgument("Q.md", parse(ROOT_FAN))).toEqual([]);
  });
});

describe("premiseHints", () => {
  /**
   * The bare-premise hints for an argument note's live text.
   *
   * @param index - The index.
   * @param id - The note.
   * @param text - Its live FAN text.
   * @returns The parsed text and the hints.
   */
  function hints(index: ReturnType<typeof load>, id: string, text: string) {
    const scope = index.scopeOf(id);
    const doc = parse(text, { externalLabels: scope.labels, externalBindings: scope.bindings });
    return { doc, hints: index.premiseHints(id, doc) };
  }

  it("hints on a labelled bare premise, placed on the premise and naming its label", () => {
    const index = load();
    const { doc, hints: found } = hints(index, "Root.md", ROOT_FAN);
    expect(found).toEqual([
      expect.objectContaining({
        code: "FAN-link",
        severity: "hint",
        message: "Premise {P2} has no sub-argument or finding.",
        span: doc.arguments[0]!.premises[1]!.span,
      }),
    ]);
  });

  it("offers to create a sub-argument for the premise, not a text edit", () => {
    const [hint] = hints(load(), "Root.md", ROOT_FAN).hints;
    expect(hint?.develop).toEqual({ label: "Create sub-argument for {P2}", premise: "P2" });
    expect(hint?.fix).toBeUndefined();
  });

  it("doesn't hint on a premise a child note supports, ignoring the label's case", () => {
    const index = load(
      withNotes(
        argumentVault(),
        n("Child", { type: "argument", parent: "[[Root]]", supports: "p1" }, CHILD_FAN),
      ),
    );
    const labels = hints(index, "Root.md", ROOT_FAN).hints.map((h) => h.develop?.premise);
    expect(labels).toEqual(["P2"]);
  });

  it("doesn't hint on a premise labelled with a finding id", () => {
    const { hints: found } = hints(load(), "Child.md", CHILD_FAN);
    expect(found.map((h) => h.develop?.premise)).toEqual(["P1"]);
  });

  it("doesn't hint on a premise without a label", () => {
    const text = ROOT_FAN.replace("the loss {P2}", "the loss");
    expect(hints(load(), "Root.md", text).hints).toEqual([]);
  });

  it("returns nothing for a note that isn't an argument", () => {
    expect(load().premiseHints("Q.md", parse(ROOT_FAN))).toEqual([]);
  });

  it("checks the live text, so a premise just typed gets a hint before the index catches up", () => {
    const text = ROOT_FAN.replace("the loss {P2}\n", "the loss {P2}\n    Latency rises {P3}\n");
    const found = hints(load(), "Root.md", text).hints.map((h) => h.develop?.premise);
    expect(found).toEqual(["P2", "P3"]);
  });
});
