/**
 * Drafts of new argument notes: a root argument for a claim, a child that develops a premise, a
 * counter-argument that addresses a defeater, and a child split off from a note that holds two
 * arguments (`docs/implementation-plan.md` §4.2).
 *
 * @remarks
 * A draft is host-neutral: a suggested name, the properties as a plain object, and the FAN body.
 * The host turns it into a note in its own format (YAML frontmatter and a `fan` fence in
 * Obsidian), and supplies the link maker, so no link syntax is hard-wired. The builder never
 * writes a counter-argument's conclusion: that is the author's to word.
 */
import { labelKey, parse, type Chunk, type FanDocument, type Split } from "fan-core";
import type { ResearchIndex } from "./ResearchIndex";
import type { NoteId } from "./types";

/** A new note, ready for the host to write. */
export interface ArgumentDraft {
  /** The suggested note name, safe as a file name and at most 60 characters. */
  name: string;
  /** The note's properties. */
  properties: Record<string, unknown>;
  /** The FAN body, ending in a newline, without a fence. */
  fan: string;
}

/** Writes a link to a note, as the host's syntax wants it (e.g. `[[Title]]`). */
export type LinkMaker = (id: NoteId) => string;

/** What a child argument hangs off: one of these is set, or neither for a loose split. */
interface ChildLinks {
  /** The parent's premise label it develops. */
  supports?: string;
  /** The parent's defeater label it counters. */
  addresses?: string;
}

/** The longest suggested note name. */
const MAX_NAME = 60;

/**
 * Draft a child argument that develops a premise of an argument note.
 *
 * @param index - The research index.
 * @param argument - The argument note holding the premise.
 * @param label - The premise's label.
 * @param makeLink - Writes the link to the parent.
 * @returns The draft, or undefined when the note's argument has no premise with that label.
 *
 * @example
 * ```ts
 * developPremiseDraft(index, "Arguments/C1.md", "P2", link);
 * // { name: "P2 – Compute savings …", properties: { parent, supports: "P2", … }, fan: "believing\n    {P2}\n…" }
 * ```
 */
export function developPremiseDraft(
  index: ResearchIndex,
  argument: NoteId,
  label: string,
  makeLink: LinkMaker,
): ArgumentDraft | undefined {
  const chunk = findLabel(index.fanOf(argument)?.arguments[0]?.premises, label);
  if (!chunk) return undefined;
  return {
    name: noteName(`${chunk.label} – ${chunk.text}`),
    properties: childProperties(makeLink(argument), { supports: chunk.label! }),
    fan: `believing\n    {${chunk.label}}\nis justified by these premises\n`,
  };
}

/**
 * Draft a counter-argument that addresses a defeater of an argument note.
 *
 * @param index - The research index.
 * @param argument - The argument note holding the defeater.
 * @param label - The defeater's label.
 * @param makeLink - Writes the link to the parent.
 * @returns The draft, with an empty conclusion for the author to write, or undefined when the
 *   note's argument has no defeater with that label.
 *
 * @example
 * ```ts
 * counterDefeaterDraft(index, "Arguments/C1.md", "D1", link);
 * // { name: "D1 – Retraining preserves recall", properties: { parent, addresses: "D1", … }, fan: "% addresses {D1}\nbelieving\n    \n…" }
 * ```
 */
export function counterDefeaterDraft(
  index: ResearchIndex,
  argument: NoteId,
  label: string,
  makeLink: LinkMaker,
): ArgumentDraft | undefined {
  const chunk = findLabel(index.fanOf(argument)?.arguments[0]?.defeaters, label);
  if (!chunk) return undefined;
  return {
    name: noteName(`${chunk.label} – ${chunk.text}`),
    properties: childProperties(makeLink(argument), { addresses: chunk.label! }),
    fan: `% addresses {${chunk.label}}\nbelieving\n    \nis justified by these premises\n`,
  };
}

/**
 * Draft a root argument for a claim, concluding the claim's title.
 *
 * @param index - The research index.
 * @param claim - The claim.
 * @param makeLink - Writes the link to the claim.
 * @returns The draft, or undefined when the note isn't a claim.
 *
 * @example
 * ```ts
 * rootArgumentDraft(index, "Claims/Unsuitable.md", link);
 * // { name: "Argument – Unsuitable", properties: { type: "argument", claim: "[[Unsuitable]]", … }, fan: "believing\n    Unsuitable\n…" }
 * ```
 */
export function rootArgumentDraft(
  index: ResearchIndex,
  claim: NoteId,
  makeLink: LinkMaker,
): ArgumentDraft | undefined {
  if (index.note(claim)?.kind !== "claim") return undefined;
  const title = index.title(claim) ?? claim;
  return {
    name: noteName(`Argument – ${title}`),
    properties: { type: "argument", claim: makeLink(claim), "fan-verdict": "unreviewed" },
    fan: `believing\n    ${title}\nis justified by these premises\n`,
  };
}

/**
 * Draft a child note from an argument split off another note (the `FAN-atomic` fix).
 *
 * @param parent - The note the argument is split off; it becomes the parent.
 * @param doc - That note's FAN, parsed, to name the child after the premise or defeater it hangs
 *   off.
 * @param split - The split, from `splitArgument`.
 * @param makeLink - Writes the link to the parent.
 * @returns The draft: `supports` or `addresses` from the split, the argument's text as the body.
 *
 * @example
 * ```ts
 * const doc = parse(text);
 * const split = splitArgument(doc, 1)!;
 * splitDraft("Arguments/C1.md", doc, split, link); // { name: "P1 – …", properties: { parent, supports: "P1", … }, fan: split.text + "\n" }
 * ```
 */
export function splitDraft(
  parent: NoteId,
  doc: FanDocument,
  split: Split,
  makeLink: LinkMaker,
): ArgumentDraft {
  const main = doc.arguments[0];
  const label = split.supports ?? split.addresses;
  const hangsOff =
    split.supports !== undefined
      ? findLabel(main?.premises, split.supports)
      : findLabel(main?.defeaters, split.addresses);
  const own = parse(split.text).arguments[0]?.conclusion;
  const text = hangsOff?.text ?? (own?.ref === undefined ? own?.text : undefined) ?? "argument";
  const links: ChildLinks = {};
  if (split.supports !== undefined) links.supports = split.supports;
  if (split.addresses !== undefined) links.addresses = split.addresses;
  return {
    name: noteName(label === undefined ? text : `${label} – ${text}`),
    properties: childProperties(makeLink(parent), links),
    fan: `${split.text}\n`,
  };
}

/**
 * Turn text into a note name: without bound-term marks or characters a file name can't hold,
 * whitespace collapsed, and shortened to 60 characters at a word boundary.
 *
 * @param text - Any text.
 * @returns The name; ends in "…" when shortened.
 *
 * @example
 * ```ts
 * noteName("<Sparse attention> is: unsuitable"); // "Sparse attention is unsuitable"
 * ```
 */
export function noteName(text: string): string {
  const clean = text
    .replace(/<([^<>]*)>/g, "$1")
    .replace(/[\\/:*?"<>|#^[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (clean.length <= MAX_NAME) return clean;
  const cut = clean.slice(0, MAX_NAME - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > 0 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/**
 * The properties of a new child argument.
 *
 * @param parent - The link to the parent.
 * @param links - `supports` or `addresses`, if any.
 * @returns The properties, in the order they are written.
 */
function childProperties(parent: string, links: ChildLinks): Record<string, unknown> {
  return { type: "argument", parent, ...links, "fan-verdict": "unreviewed" };
}

/**
 * The chunk with a label.
 *
 * @param chunks - Chunks to search; undefined counts as none.
 * @param label - The label; undefined finds nothing.
 * @returns The chunk, or undefined.
 */
function findLabel(
  chunks: readonly Chunk[] | undefined,
  label: string | undefined,
): Chunk | undefined {
  if (label === undefined) return undefined;
  return chunks?.find((c) => c.label !== undefined && labelKey(c.label) === labelKey(label));
}
