/**
 * Quick fixes for diagnostics, as plain text edits that any editor can apply.
 */
import type { Binding, Diagnostic, FanDocument } from "./ast";
import { normalizeTerm } from "./lexer";

/** A replacement of the text between two offsets. */
export interface TextEdit {
  /** Offset of the first character replaced. */
  from: number;
  /** Offset just past the last character replaced (equal to `from` for an insertion). */
  to: number;
  /** The new text. */
  insert: string;
}

/**
 * The "wrap in angle brackets" fix for a bound term used without its marks (Rule 5).
 *
 * @remarks
 * Offered only when the diagnostic covers exactly an unmarked occurrence of a bound term. When a
 * chunk is joined from several lines, the validator falls back to the whole chunk's span; that
 * span is not a term, so no fix is offered. A marked term that nothing binds gets no fix either:
 * the author has to add the binding.
 *
 * @param doc - The document the diagnostic came from.
 * @param diagnostic - One of its diagnostics.
 * @param externalBindings - Bindings made outside the text (for example in parent arguments),
 *   as passed to `parse`.
 * @returns The edit, or undefined when this fix does not apply.
 *
 * @example
 * ```ts
 * const edit = wrapTermFix(doc, doc.diagnostics[0]); // { from: 52, to: 60, insert: "<eligible>" }
 * ```
 */
export function wrapTermFix(
  doc: FanDocument,
  diagnostic: Diagnostic,
  externalBindings: Iterable<Pick<Binding, "term">> = [],
): TextEdit | undefined {
  if (diagnostic.code !== "FAN-5") return undefined;
  const { start, end } = diagnostic.span;
  const occurrence = doc.text.slice(start, end);
  if (/^[</]/.test(occurrence)) return undefined;
  const bound = new Set(
    [...doc.leadingBindings, ...doc.arguments.flatMap((a) => a.bindings), ...externalBindings].map(
      (b) => normalizeTerm(b.term),
    ),
  );
  if (!bound.has(normalizeTerm(occurrence))) return undefined;
  return { from: start, to: end, insert: `<${occurrence}>` };
}
