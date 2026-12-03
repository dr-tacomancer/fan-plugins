/**
 * The small vault shared by the evidence matrix and Bases matrix model tests, with the helpers
 * that build its notes and index.
 */
import { ResearchIndex, type NoteInput } from "../src/ResearchIndex";

/**
 * Make a note input whose id is `<name>.md`.
 *
 * @param name - The basename.
 * @param properties - Its properties.
 * @returns The note input.
 */
export const n = (name: string, properties: Record<string, unknown>): NoteInput => ({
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
export function source(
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
export function indexOf(notes: NoteInput[], weights?: readonly string[]): ResearchIndex {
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
export function vault(): NoteInput[] {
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
