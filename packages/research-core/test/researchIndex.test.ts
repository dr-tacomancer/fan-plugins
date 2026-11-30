/**
 * Tests for `ResearchIndex`: lookups in both directions, link resolution, incremental updates
 * and debounced events.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

/** A small vault: one question, two claims, a source with two findings and three links. */
function vault(): NoteInput[] {
  return [
    n("Q", { type: "research-question", status: "open" }),
    n("C1", { type: "claim", questions: ["[[Q]]"], assessment: "doubted" }),
    n("C2", { type: "claim", questions: "[[Q]]" }),
    n("lee", {
      type: "source",
      citekey: "lee",
      findings: [
        { id: "f-lee-aaaa", text: "Recall drops" },
        { id: "f-lee-bbbb", text: "Compute halves" },
      ],
      evidence: [
        { finding: "f-lee-aaaa", claim: "[[C1]]", stance: "contradicts", weight: "moderate" },
        { finding: "f-lee-bbbb", claim: "[[C1]]", stance: "supports", weight: "weak" },
        { finding: "f-lee-aaaa", claim: "[[C2]]", stance: "related", weight: "weak" },
      ],
    }),
    n("A1", { type: "argument", claim: "[[C1]]" }),
    n("A2", { type: "argument", parent: "[[A1]]", supports: "P1" }),
  ];
}

/**
 * Make an index whose resolver maps `[[Name]]` (optionally `[[Name|alias]]`) to `Name.md` when
 * that note is currently known, mimicking a host's link resolution.
 *
 * @param known - The ids the resolver treats as existing; the test keeps it current.
 * @returns The index.
 */
function makeIndex(known: Set<string>): ResearchIndex {
  return new ResearchIndex({
    resolve: (link) => {
      const m = /^\[\[([^|\]]+)(\|[^\]]*)?\]\]$/.exec(link.trim());
      const id = m ? `${m[1]}.md` : null;
      return id && known.has(id) ? id : null;
    },
  });
}

/** A loaded index and the ids its resolver treats as existing. */
interface Loaded {
  /** The index. */
  index: ResearchIndex;
  /** Ids the resolver resolves to; tests add and remove ids as they change the vault. */
  known: Set<string>;
}

/**
 * Load a set of notes into a fresh index.
 *
 * @param notes - The notes.
 * @returns The index and the resolver's set of known ids.
 */
function loaded(notes: NoteInput[]): Loaded {
  const known = new Set(notes.map((x) => x.id));
  const index = makeIndex(known);
  index.load(notes);
  return { index, known };
}

/**
 * Everything the index exposes, as one comparable value.
 *
 * @param index - The index.
 * @returns A plain snapshot.
 */
function snapshot(index: ResearchIndex): unknown {
  return {
    notes: [...index.questions(), ...index.claims(), ...index.sources(), ...index.arguments()],
    claimsOf: index.questions().map((q) => [q.id, index.claimsOf(q.id).map((c) => c.id)]),
    evidence: index.claims().map((c) => [c.id, index.evidenceFor(c.id)]),
    roots: index.claims().map((c) => [c.id, index.rootArgumentsOf(c.id).map((a) => a.id)]),
    findings: [...index.findingIds()].sort(),
    problems: index.problems(),
  };
}

describe("ResearchIndex: lookups (row 20)", () => {
  it("finds a question's claims from the claims' questions", () => {
    const { index } = loaded(vault());
    expect(index.claimsOf("Q.md").map((c) => c.id)).toEqual(["C1.md", "C2.md"]);
  });

  it("finds a claim's evidence links with their finding and source", () => {
    const { index } = loaded(vault());
    const entries = index.evidenceFor("C1.md");
    expect(entries.map((e) => [e.finding.text, e.link.stance, e.source.id])).toEqual([
      ["Recall drops", "contradicts", "lee.md"],
      ["Compute halves", "supports", "lee.md"],
    ]);
  });

  it("finds a finding and its source by id, and lists every finding id", () => {
    const { index } = loaded(vault());
    expect(index.finding("f-lee-bbbb")?.source.id).toBe("lee.md");
    expect(index.finding("f-none-0000")).toBeUndefined();
    expect([...index.findingIds()].sort()).toEqual(["f-lee-aaaa", "f-lee-bbbb"]);
  });

  it("finds a claim's root arguments", () => {
    const { index } = loaded(vault());
    expect(index.rootArgumentsOf("C1.md").map((a) => a.id)).toEqual(["A1.md"]);
  });

  it("returns empty results for unknown ids", () => {
    const { index } = loaded(vault());
    expect(index.claimsOf("nope.md")).toEqual([]);
    expect(index.evidenceFor("nope.md")).toEqual([]);
    expect(index.note("nope.md")).toBeUndefined();
  });

  it("ignores notes that aren't research notes", () => {
    const { index } = loaded([...vault(), n("Daily", { tags: ["x"] })]);
    expect(index.note("Daily.md")).toBeUndefined();
  });
});

describe("ResearchIndex: links and problems (row 21)", () => {
  it("drops a link that doesn't resolve and records a problem", () => {
    const { index } = loaded([
      n("Q", { type: "research-question" }),
      n("C", { type: "claim", questions: ["[[Q]]", "[[Missing]]"] }),
    ]);
    expect(index.claimsOf("Q.md").map((c) => c.id)).toEqual(["C.md"]);
    expect(index.problems()).toEqual([
      { note: "C.md", property: "questions", message: expect.stringContaining("[[Missing]]") },
    ]);
  });

  it("records a problem when a link resolves to the wrong kind of note", () => {
    const { index } = loaded([
      n("Q", { type: "research-question" }),
      n("C", { type: "claim", questions: ["[[Q]]"] }),
      n("s", {
        type: "source",
        findings: [{ id: "f-s-aaaa", text: "T" }],
        evidence: [{ finding: "f-s-aaaa", claim: "[[Q]]", stance: "supports", weight: "weak" }],
      }),
    ]);
    expect(index.evidenceFor("Q.md")).toEqual([]);
    expect(index.problems()).toEqual([
      { note: "s.md", property: "evidence", message: expect.stringContaining("not a claim") },
    ]);
  });

  it("includes the problems found while parsing", () => {
    const { index } = loaded([n("C", { type: "claim", assessment: "maybe" })]);
    expect(index.problems()).toEqual([
      { note: "C.md", property: "assessment", message: expect.any(String) },
    ]);
  });

  it("keeps the first of two findings with the same id and records a problem", () => {
    const finding = { id: "f-x-aaaa", text: "T" };
    const { index } = loaded([
      n("a", { type: "source", findings: [finding] }),
      n("b", { type: "source", findings: [finding] }),
    ]);
    expect(index.finding("f-x-aaaa")?.source.id).toBe("a.md");
    expect(index.problems()).toEqual([
      { note: "b.md", property: "findings", message: expect.stringContaining("a.md") },
    ]);
  });
});

describe("ResearchIndex: duplicates", () => {
  it("leaves out the evidence links of a finding whose id another source already uses", () => {
    const finding = { id: "f-x-aaaa", text: "T" };
    const link = { finding: "f-x-aaaa", claim: "[[C]]", stance: "supports", weight: "weak" };
    const { index } = loaded([
      n("C", { type: "claim" }),
      n("a", { type: "source", findings: [finding], evidence: [link] }),
      n("b", { type: "source", findings: [finding], evidence: [link] }),
    ]);
    expect(index.evidenceFor("C.md").map((e) => e.source.id)).toEqual(["a.md"]);
  });

  it("lists a claim once under a question it names twice", () => {
    const { index } = loaded([
      n("Q", { type: "research-question" }),
      n("C", { type: "claim", questions: ["[[Q]]", "[[Q|again]]"] }),
    ]);
    expect(index.claimsOf("Q.md").map((c) => c.id)).toEqual(["C.md"]);
  });
});

describe("ResearchIndex: incremental updates (row 22)", () => {
  /**
   * Apply changes to an index and to a fresh rebuild, and compare.
   *
   * @param change - Updates the index and returns the notes a rebuild should see.
   */
  function expectSameAsRebuild(
    change: (index: ResearchIndex, known: Set<string>) => NoteInput[],
  ): void {
    const { index, known } = loaded(vault());
    const after = change(index, known);
    index.flush();
    expect(snapshot(index)).toEqual(snapshot(loaded(after).index));
  }

  it("handles a changed note", () => {
    expectSameAsRebuild((index) => {
      const notes = vault();
      const changed = n("C2", { type: "claim", questions: [], assessment: "accepted" });
      index.upsert(changed);
      return notes.map((x) => (x.id === changed.id ? changed : x));
    });
  });

  it("handles a new note that makes a dangling link resolve", () => {
    expectSameAsRebuild((index, known) => {
      const extra = n("C3", { type: "claim", questions: ["[[Q]]"] });
      const src = n("s", {
        type: "source",
        findings: [{ id: "f-s-aaaa", text: "T" }],
        evidence: [{ finding: "f-s-aaaa", claim: "[[C3]]", stance: "supports", weight: "weak" }],
      });
      index.upsert(src);
      known.add(extra.id);
      index.upsert(extra);
      known.add(src.id);
      return [...vault(), extra, src];
    });
  });

  it("handles a deleted note", () => {
    expectSameAsRebuild((index, known) => {
      known.delete("C1.md");
      index.remove("C1.md");
      return vault().filter((x) => x.id !== "C1.md");
    });
  });

  it("handles a renamed note, re-reading its basename", () => {
    expectSameAsRebuild((index, known) => {
      const renamed = n("lee2025", {
        ...(vault()[3]!.properties as Record<string, unknown>),
        citekey: undefined,
      });
      known.delete("lee.md");
      known.add(renamed.id);
      index.rename("lee.md", renamed);
      return [...vault().filter((x) => x.id !== "lee.md"), renamed];
    });
  });

  it("applies nothing until flushed", () => {
    const { index } = loaded(vault());
    index.remove("C1.md");
    expect(index.note("C1.md")).toBeDefined();
    index.flush();
    expect(index.note("C1.md")).toBeUndefined();
  });
});

describe("ResearchIndex: debounced events (row 23)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("emits one index-updated after a burst, 300 ms after the last change", () => {
    const { index } = loaded(vault());
    const updated = vi.fn();
    index.on("index-updated", updated);
    index.upsert(n("C2", { type: "claim", questions: ["[[Q]]"], assessment: "rejected" }));
    vi.advanceTimersByTime(200);
    index.upsert(n("C2", { type: "claim", questions: ["[[Q]]"], assessment: "accepted" }));
    vi.advanceTimersByTime(299);
    expect(updated).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(updated).toHaveBeenCalledTimes(1);
    expect(index.note("C2.md")).toMatchObject({ assessment: "accepted" });
  });

  it("emits question-updated:<id> once for each question whose view changed", () => {
    const known = new Set(
      vault()
        .map((x) => x.id)
        .concat("Q2.md"),
    );
    const index = makeIndex(known);
    index.load([...vault(), n("Q2", { type: "research-question" })]);
    const q1 = vi.fn();
    const q2 = vi.fn();
    index.on("question-updated:Q.md", q1);
    index.on("question-updated:Q2.md", q2);
    // Two edits that both touch Q: a claim's assessment and a source's evidence weight.
    index.upsert(n("C2", { type: "claim", questions: ["[[Q]]"], assessment: "accepted" }));
    const lee = vault()[3]!;
    const props = structuredClone(lee.properties) as Record<"evidence", Record<"weight", string>[]>;
    props.evidence[0]!.weight = "strong";
    index.upsert({ ...lee, properties: props });
    vi.advanceTimersByTime(300);
    expect(q1).toHaveBeenCalledTimes(1);
    expect(q2).not.toHaveBeenCalled();
  });

  it("stops calling a listener after it unsubscribes", () => {
    const { index } = loaded(vault());
    const updated = vi.fn();
    const off = index.on("index-updated", updated);
    off();
    index.remove("A2.md");
    vi.advanceTimersByTime(300);
    expect(updated).not.toHaveBeenCalled();
  });

  it("uses the timer the host supplies", () => {
    const set = vi.fn((fn: () => void) => fn);
    const clear = vi.fn();
    const index = new ResearchIndex({ resolve: () => null, timer: { set, clear }, debounceMs: 50 });
    index.upsert(n("Q", { type: "research-question" }));
    index.upsert(n("Q", { type: "research-question", status: "done" }));
    expect(set).toHaveBeenCalledTimes(2);
    expect(set).toHaveBeenLastCalledWith(expect.any(Function), 50);
    expect(clear).toHaveBeenCalledTimes(1);
    (set.mock.results[1]!.value as () => void)();
    expect(index.note("Q.md")).toMatchObject({ status: "done" });
  });

  it("drops queued changes and listeners on dispose", () => {
    const { index } = loaded(vault());
    const updated = vi.fn();
    index.on("index-updated", updated);
    index.remove("C1.md");
    index.dispose();
    vi.advanceTimersByTime(300);
    expect(updated).not.toHaveBeenCalled();
    expect(index.note("C1.md")).toBeDefined();
  });

  it("emits index-updated on load", () => {
    const index = makeIndex(new Set());
    const updated = vi.fn();
    index.on("index-updated", updated);
    index.load([]);
    expect(updated).toHaveBeenCalledTimes(1);
  });
});
