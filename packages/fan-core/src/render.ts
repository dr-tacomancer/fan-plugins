/**
 * The reading-view render model: FAN text as lines of styled segments.
 *
 * @remarks
 * Hosts paint these segments with their own DOM or UI toolkit. The model is lossless: joining
 * each line's segments, and the lines with `\n`, gives back the parsed text exactly.
 */
import type { FanDocument, KeyphraseKind } from "./ast";
import { tokens, type TokenKind, type TokenOptions } from "./tokens";

/** A run of text on one line, styled by the token it belongs to (if any). */
export interface Segment {
  /** The text, never containing a newline. */
  text: string;
  /** The token kind; undefined for plain chunk text and whitespace. */
  kind?: TokenKind;
  /** For keyphrase segments, the kind of block the keyphrase opens; undefined otherwise. */
  keyphrase?: KeyphraseKind;
}

/** One physical line of FAN text. */
export interface RenderLine {
  /** The line's segments in order; empty for a blank line. */
  segments: Segment[];
}

/**
 * Split a parsed document into lines of styled segments.
 *
 * @param doc - A document from `parse`, valid or not.
 * @param options - How to recognise finding labels.
 * @returns One entry per line of `doc.text` (a trailing newline gives a final empty line).
 *
 * @example
 * ```ts
 * renderLines(parse("believing\n  A {C1}"))[1]?.segments;
 * // [{ text: "  A " }, { text: "{C1}", kind: "label" }]
 * ```
 */
export function renderLines(doc: FanDocument, options: TokenOptions = {}): RenderLine[] {
  const text = doc.text;
  const runs: Segment[] = [];
  let at = 0;
  for (const token of tokens(doc, options)) {
    if (token.from > at) runs.push({ text: text.slice(at, token.from) });
    const run: Segment = { text: text.slice(token.from, token.to), kind: token.kind };
    if (token.keyphrase !== undefined) run.keyphrase = token.keyphrase;
    runs.push(run);
    at = token.to;
  }
  if (at < text.length) runs.push({ text: text.slice(at) });

  const lines: RenderLine[] = [{ segments: [] }];
  for (const run of runs) {
    run.text.split("\n").forEach((piece, i) => {
      if (i > 0) lines.push({ segments: [] });
      if (piece !== "") lines.at(-1)?.segments.push({ ...run, text: piece });
    });
  }
  return lines;
}
