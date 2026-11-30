/**
 * A small vault with a compound argument, shared by the argument tests: one question, one claim,
 * a root argument with a child that develops P1 and a counter-argument that addresses D2, and
 * three sources.
 */
import { ResearchIndex, type NoteInput, type ResearchIndexOptions } from "../src/ResearchIndex";

/**
 * Make a note input whose id is `<name>.md`.
 *
 * @param name - The basename.
 * @param properties - Its properties.
 * @param fan - The text of its first `fan` block, if any.
 * @returns The note input.
 */
export const n = (name: string, properties: Record<string, unknown>, fan?: string): NoteInput => ({
  id: `${name}.md`,
  basename: name,
  properties,
  ...(fan === undefined ? {} : { fan }),
});

/** The claim's title, which the root's conclusion matches (ignoring term marks). */
export const CLAIM = "Sparse attention is unsuitable for long context";

/** The root argument's FAN. */
export const ROOT_FAN = `with these bindings
    <long context> : inputs exceeding 32k tokens
believing
    Sparse attention is unsuitable for <long context> {C1}
is justified by these premises
    Recall degrades {P1}
    Compute savings do not offset the loss {P2}
unless
    Retraining preserves recall {D1}
    The drop appears only on synthetic benchmarks {D2}
    Nair find retrofits keep recall {f-nair-dddd}
`;

/** The child that develops P1. Its own P1 is note-local and differs from the root's P1. */
export const CHILD_FAN = `believing
    {P1}
is justified by these premises
    Lee & Park observe a recall drop {f-lee-aaaa}
    Our evaluation reproduced it at <long context> {P1}
`;

/** The counter-argument that addresses D2. */
export const COUNTER_FAN = `% addresses {D2}
believing
    The drop also appears on real workloads {C}
is justified by these premises
    Ortiz report it on production logs {f-ortiz-cccc}
`;

/**
 * The sample vault's notes.
 *
 * @returns The notes, in no particular order.
 */
export function argumentVault(): NoteInput[] {
  return [
    n("Q", { type: "research-question", status: "active" }),
    n(CLAIM, { type: "claim", questions: ["[[Q]]"] }),
    n("Root", { type: "argument", claim: `[[${CLAIM}]]`, "fan-verdict": "needs-work" }, ROOT_FAN),
    n("Child", { type: "argument", parent: "[[Root]]", supports: "P1" }, CHILD_FAN),
    n("Counter", { type: "argument", parent: "[[Root]]", addresses: "D2" }, COUNTER_FAN),
    n("lee", {
      type: "source",
      citekey: "lee2025",
      year: 2025,
      findings: [
        { id: "f-lee-aaaa", text: "Lee & Park observe a recall drop", locator: "p. 7" },
        { id: "f-lee-bbbb", text: "Long inputs lose recall" },
      ],
      evidence: [
        { finding: "f-lee-aaaa", claim: `[[${CLAIM}]]`, stance: "supports", weight: "strong" },
        { finding: "f-lee-bbbb", claim: `[[${CLAIM}]]`, stance: "contradicts", weight: "weak" },
      ],
    }),
    n("nair", {
      type: "source",
      citekey: "nair2026",
      year: 2026,
      findings: [{ id: "f-nair-dddd", text: "Nair find retrofits keep recall" }],
      evidence: [
        {
          finding: "f-nair-dddd",
          claim: `[[${CLAIM}]]`,
          stance: "contradicts",
          weight: "moderate",
        },
      ],
    }),
    n("ortiz", {
      type: "source",
      citekey: "ortiz2026",
      year: 2026,
      findings: [{ id: "f-ortiz-cccc", text: "Ortiz report it on production logs" }],
      evidence: [
        { finding: "f-ortiz-cccc", claim: `[[${CLAIM}]]`, stance: "contradicts", weight: "weak" },
      ],
    }),
  ];
}

/**
 * Make an index whose resolver maps `[[Name]]` to `Name.md` when that note is in `known`.
 *
 * @param known - The ids the resolver treats as existing.
 * @param options - Further index options, such as a timer.
 * @returns The index.
 */
export function makeIndex(
  known: Set<string>,
  options: Omit<ResearchIndexOptions, "resolve"> = {},
): ResearchIndex {
  return new ResearchIndex({
    ...options,
    resolve: (link) => {
      const m = /^\[\[([^|\]]+)(\|[^\]]*)?\]\]$/.exec(link.trim());
      const id = m ? `${m[1]}.md` : null;
      return id && known.has(id) ? id : null;
    },
  });
}

/**
 * Load notes into a fresh index.
 *
 * @param notes - The notes; defaults to {@link argumentVault}.
 * @returns The loaded index.
 */
export function load(notes: NoteInput[] = argumentVault()): ResearchIndex {
  const index = makeIndex(new Set(notes.map((x) => x.id)));
  index.load(notes);
  return index;
}

/**
 * Replace (or add) notes in a vault by id.
 *
 * @param notes - The vault.
 * @param changes - Notes to put in place of those with the same id.
 * @returns The new vault.
 */
export function withNotes(notes: NoteInput[], ...changes: NoteInput[]): NoteInput[] {
  const ids = new Set(changes.map((c) => c.id));
  return [...notes.filter((x) => !ids.has(x.id)), ...changes];
}
