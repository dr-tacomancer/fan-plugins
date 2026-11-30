/**
 * Edits the argument builder makes to FAN text: insert a premise or defeater, replace a chunk's
 * text, split an extra argument off, and rename labels for export (`docs/implementation-plan.md`
 * §4.2, §5.3).
 *
 * @remarks
 * Every function takes a parsed document and returns plain {@link TextEdit}s (or new text) with
 * offsets into that document's text, so any editor host can apply them. The builder works on a
 * note's single argument (ADR-0001): inserts go to the end of the right block rather than at the
 * cursor, so they always produce valid FAN.
 */
import type { Argument, Block, Chunk, FanDocument } from "./ast";
import type { TextEdit } from "./fixes";
import { addressesLabel } from "./graph";
import { labelKey } from "./lexer";

/** The result of inserting a chunk: the edit and the label the chunk carries. */
export interface Insertion {
  /** The edit to apply to the document's text. */
  edit: TextEdit;
  /** The label written on the new chunk. */
  label: string;
}

/** The result of {@link splitArgument}. */
export interface Split {
  /** Removes the argument (and the blank lines before it) from the text. */
  edit: TextEdit;
  /** The argument as written, with the comment lines directly above it, without a final newline. */
  text: string;
  /** The label its conclusion refers to (`believing {P1}`), if any. */
  supports?: string;
  /** The label of its `% addresses {D1}` comment, if any. */
  addresses?: string;
}

/**
 * Where a label appears, for {@link relabel}: on a chunk (`label`), as a conclusion that refers
 * to a label (`conclusion`, as in a child note's `believing {P1}`), as any other reference
 * (`ref`), or in a `% addresses {…}` comment (`comment`).
 */
export type LabelSite = "label" | "conclusion" | "ref" | "comment";

/** The indentation used when the text gives no example to copy. */
const DEFAULT_INDENT = "    ";

/**
 * Apply one edit to a text.
 *
 * @param text - The text the edit's offsets refer to.
 * @param edit - The edit.
 * @returns The edited text.
 *
 * @example
 * ```ts
 * applyEdit("ab", { from: 1, to: 1, insert: "X" }); // "aXb"
 * ```
 */
export function applyEdit(text: string, edit: TextEdit): string {
  return text.slice(0, edit.from) + edit.insert + text.slice(edit.to);
}

/**
 * Add a premise to the end of the first argument's premise block.
 *
 * @remarks
 * The premise block is the implicit reasoning block, or the `to these premises` block after
 * explicit reasoning. The new chunk goes on its own line after the block's last chunk (after any
 * trailing comment), indented like that chunk.
 *
 * @param doc - The parsed text.
 * @param text - The premise, without a label.
 * @param label - The label to write; defaults to the next free `P<n>`.
 * @returns The edit and the label, or undefined when the argument has no premise block.
 *
 * @example
 * ```ts
 * insertPremise(parse(text), "Latency grows"); // { edit, label: "P3" }
 * ```
 */
export function insertPremise(
  doc: FanDocument,
  text: string,
  label?: string,
): Insertion | undefined {
  const argument = doc.arguments[0];
  if (!argument) return undefined;
  const block = argument.blocks.find(
    (b) => b.heading?.kind === "implicit-reasoning" || b.heading?.kind === "premises",
  );
  if (!block) return undefined;
  const chosen = label ?? nextLabel(doc, "P");
  return { edit: appendToBlock(doc, block, `${text} {${chosen}}`), label: chosen };
}

/**
 * Add a defeater to the first argument's `unless` block, creating the block at the end of the
 * argument when it has none.
 *
 * @param doc - The parsed text.
 * @param text - The defeater, without a label.
 * @param label - The label to write; defaults to the next free `D<n>`.
 * @returns The edit and the label, or undefined when the text holds no argument.
 *
 * @example
 * ```ts
 * insertDefeater(parse(text), "Benchmarks are synthetic"); // { edit, label: "D2" }
 * ```
 */
export function insertDefeater(
  doc: FanDocument,
  text: string,
  label?: string,
): Insertion | undefined {
  const argument = doc.arguments[0];
  if (!argument) return undefined;
  const chosen = label ?? nextLabel(doc, "D");
  const chunk = `${text} {${chosen}}`;
  const block = argument.blocks.find((b) => b.heading?.kind === "unless");
  if (block) return { edit: appendToBlock(doc, block, chunk), label: chosen };
  const at = lineEnd(doc.text, argumentEnd(argument));
  const indent = indentOf(doc.text, argument.premises.at(-1)?.span.start);
  return {
    edit: { from: at, to: at, insert: `\nunless\n${indent}${chunk}` },
    label: chosen,
  };
}

/**
 * Replace a chunk's text, keeping its label.
 *
 * @param chunk - The chunk, from a parsed document.
 * @param text - The new text, without a label.
 * @returns The edit, covering the whole chunk.
 *
 * @example
 * ```ts
 * replaceChunkText(doc.arguments[0].conclusion, claimTitle); // sync conclusion to claim title
 * ```
 */
export function replaceChunkText(chunk: Chunk, text: string): TextEdit {
  const insert = chunk.label === undefined ? text : `${text} {${chunk.label}}`;
  return { from: chunk.span.start, to: chunk.span.end, insert };
}

/**
 * Cut an argument out of a text, for moving it into a child note.
 *
 * @param doc - The parsed text.
 * @param index - Which argument, 0-based; the first argument stays, so it must be ≥ 1.
 * @returns The removal edit, the argument's text and what it hangs off, or undefined when
 *   `index` is 0 or out of range.
 *
 * @example
 * ```ts
 * const split = splitArgument(parse(noteFan), 1);
 * // split.supports === "P1" when the argument starts `believing {P1}`
 * ```
 */
export function splitArgument(doc: FanDocument, index: number): Split | undefined {
  const argument = doc.arguments[index];
  if (index < 1 || !argument) return undefined;
  const leading = argument.comments.filter((c) => c.span.start < argument.span.start);
  const start = lineStart(
    doc.text,
    Math.min(argument.span.start, ...leading.map((c) => c.span.start)),
  );
  const end = lineEnd(doc.text, argumentEnd(argument));
  // Also remove the line break and blank lines before the argument, so no gap is left.
  let from = start;
  while (from > 0 && /\s/.test(doc.text[from - 1]!)) from -= 1;
  const split: Split = { edit: { from, to: end, insert: "" }, text: doc.text.slice(start, end) };
  const supports = argument.conclusion?.ref;
  const addresses = addressesLabel(argument);
  if (addresses !== undefined) split.addresses = addresses;
  else if (supports !== undefined) split.supports = supports;
  return split;
}

/**
 * Rename the labels in a text: chunk labels, references (`{P1}` chunks) and the labels in
 * `% addresses {…}` comments.
 *
 * @remarks
 * Used by export (ADR-0003), which decides each new name. Everything else is kept as written.
 *
 * @param doc - The parsed text.
 * @param rename - Returns the new name for a label at a site; return the label itself to keep it.
 * @returns The text with the labels renamed.
 *
 * @example
 * ```ts
 * relabel(parse(child), (label) => `P2.${label}`);
 * ```
 */
export function relabel(
  doc: FanDocument,
  rename: (label: string, site: LabelSite) => string,
): string {
  const edits: TextEdit[] = [];
  const conclusions = new Set(doc.arguments.map((a) => a.conclusion));
  for (const chunk of doc.blocks.flatMap((b) => b.chunks)) {
    const name = chunk.ref ?? chunk.label;
    if (name === undefined) continue;
    const site: LabelSite =
      chunk.ref === undefined ? "label" : conclusions.has(chunk) ? "conclusion" : "ref";
    const source = doc.text.slice(chunk.span.start, chunk.span.end);
    const open = source.lastIndexOf("{");
    const close = source.lastIndexOf("}");
    if (open < 0 || close < open) continue;
    edits.push({
      from: chunk.span.start + open,
      to: chunk.span.start + close + 1,
      insert: `{${rename(name, site)}}`,
    });
  }
  for (const comment of doc.comments) {
    const m = /^(\s*addresses\s*)\{([^{}]+)\}/i.exec(comment.text);
    if (!m) continue;
    // The comment's span starts at the `%`; its text starts one character later.
    const from = comment.span.start + 1 + m[1]!.length;
    edits.push({
      from,
      to: from + m[2]!.length + 2,
      insert: `{${rename(m[2]!.trim(), "comment")}}`,
    });
  }
  return edits
    .sort((a, b) => b.from - a.from)
    .reduce((text, edit) => applyEdit(text, edit), doc.text);
}

/**
 * The next free label with a prefix: one more than the highest `<prefix><n>` label in the text.
 *
 * @remarks
 * References are not counted: in a child note, `believing {P2}` names the parent's label, and the
 * child's own labels are note-local.
 *
 * @param doc - The parsed text.
 * @param prefix - `P` or `D`.
 * @returns For example `P3`.
 */
function nextLabel(doc: FanDocument, prefix: string): string {
  const pattern = new RegExp(`^${prefix}(\\d+)$`, "i");
  let highest = 0;
  for (const chunk of doc.blocks.flatMap((b) => b.chunks)) {
    const m = chunk.label === undefined ? null : pattern.exec(labelKey(chunk.label));
    if (m) highest = Math.max(highest, Number(m[1]));
  }
  return `${prefix}${highest + 1}`;
}

/**
 * Insert a chunk on its own line after a block's last chunk (or after its heading).
 *
 * @param doc - The parsed text.
 * @param block - The block.
 * @param chunk - The chunk's text, label included.
 * @returns The edit.
 */
function appendToBlock(doc: FanDocument, block: Block, chunk: string): TextEdit {
  const last = block.chunks.at(-1);
  const at = lineEnd(doc.text, last?.span.end ?? block.heading!.span.end);
  const indent = last ? indentOf(doc.text, last.span.start) : DEFAULT_INDENT;
  return { from: at, to: at, insert: `\n${indent}${chunk}` };
}

/**
 * Where an argument's text ends, including comments inside it.
 *
 * @param argument - The argument.
 * @returns The offset just past its last chunk, keyphrase or comment.
 */
function argumentEnd(argument: Argument): number {
  return Math.max(argument.span.end, ...argument.comments.map((c) => c.span.end));
}

/**
 * The indentation of the line holding an offset.
 *
 * @param text - The text.
 * @param offset - An offset, or undefined for the default.
 * @returns The line's leading whitespace, or four spaces when there is none or no offset.
 */
function indentOf(text: string, offset: number | undefined): string {
  if (offset === undefined) return DEFAULT_INDENT;
  const start = lineStart(text, offset);
  return /^[ \t]*/.exec(text.slice(start))![0] || DEFAULT_INDENT;
}

/**
 * The offset where the line holding an offset starts.
 *
 * @param text - The text.
 * @param offset - An offset into it.
 * @returns The offset just after the previous line break, or 0.
 */
function lineStart(text: string, offset: number): number {
  return text.lastIndexOf("\n", offset - 1) + 1;
}

/**
 * The offset where the line holding an offset ends.
 *
 * @param text - The text.
 * @param offset - An offset into it.
 * @returns The offset of the next line break, or the text's length.
 */
function lineEnd(text: string, offset: number): number {
  const i = text.indexOf("\n", offset);
  return i < 0 ? text.length : i;
}
