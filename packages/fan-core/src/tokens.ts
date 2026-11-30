/**
 * Styled ranges of FAN text: keyphrases, labels, references, bound terms and comments.
 *
 * @remarks
 * One token list drives every way the plugin shows FAN: editor highlighting and the reading
 * view (`docs/implementation-plan.md` §5.3). It works on any parsed document, valid or not, and
 * knows nothing about the editor it is shown in.
 */
import type { FanDocument, KeyphraseKind } from "./ast";
import { isFindingLabelDefault, markedTerms } from "./lexer";

/** What a token is, which decides how it is styled. */
export type TokenKind =
  /** A whole heading chunk, such as `is justified by these premises`. */
  | "keyphrase"
  /** A trailing `{label}` on a chunk. */
  | "label"
  /** A trailing `{f-…}` label citing a finding (ADR-0002). */
  | "finding-label"
  /** A chunk that is nothing but `{label}`: a reference to another chunk. */
  | "ref"
  /** A bound term marked with `<term>` or `/term/` (Rule 5). */
  | "term"
  /** A `%` comment, from the `%` to the end of its text. */
  | "comment";

/** A styled range of FAN text. */
export interface Token {
  /** What the range is. */
  kind: TokenKind;
  /** Offset of the first character in the parsed text. */
  from: number;
  /** Offset just past the last character. */
  to: number;
  /** For keyphrase tokens, the kind of block the keyphrase opens; undefined otherwise. */
  keyphrase?: KeyphraseKind;
}

/** Options for {@link tokens}. */
export interface TokenOptions {
  /** Whether a label cites a finding. Defaults to labels starting with `f-` (ADR-0002). */
  isFindingLabel?: (label: string) => boolean;
}

/** A trailing `{…}` with no braces inside, as Rule 7 defines a label. */
const TRAILING_LABEL = /\{([^{}]*)\}\s*$/;

/**
 * List the styled ranges of a parsed FAN document.
 *
 * @remarks
 * Each heading chunk is one keyphrase token covering the whole chunk, including any text after
 * the keyphrase (so `with these bindings` is styled as a whole). An empty label `{}` gets no
 * token; the validator reports it. Tokens never overlap.
 *
 * @param doc - A document from `parse`.
 * @param options - How to recognise finding labels.
 * @returns The tokens, sorted by position; offsets are into `doc.text`.
 *
 * @example
 * ```ts
 * tokens(parse("believing\n  A {C1}\n")).map((t) => t.kind); // ["keyphrase", "label"]
 * ```
 */
export function tokens(doc: FanDocument, options: TokenOptions = {}): Token[] {
  const isFinding = options.isFindingLabel ?? isFindingLabelDefault;
  const out: Token[] = doc.comments.map((c) => ({
    kind: "comment",
    from: c.span.start,
    to: c.span.end,
  }));
  for (const block of doc.blocks) {
    if (block.heading) {
      const { span, kind } = block.heading;
      out.push({ kind: "keyphrase", from: span.start, to: span.end, keyphrase: kind });
    }
    for (const chunk of block.chunks) {
      // Work on the raw text, not `chunk.text`: continuation lines are joined in `chunk.text`,
      // so its offsets drift from the source after the first `\`.
      const raw = doc.text.slice(chunk.span.start, chunk.span.end);
      const label = TRAILING_LABEL.exec(raw);
      const labelAt = label ? label.index : raw.length;
      for (const term of markedTerms(raw.slice(0, labelAt))) {
        out.push({
          kind: "term",
          from: chunk.span.start + term.start,
          to: chunk.span.start + term.end,
        });
      }
      const inner = label?.[1]?.trim();
      if (label && inner) {
        const kind = chunk.ref !== undefined ? "ref" : isFinding(inner) ? "finding-label" : "label";
        const from = chunk.span.start + label.index;
        out.push({ kind, from, to: from + label[0].trimEnd().length });
      }
    }
  }
  return out.sort((a, b) => a.from - b.from);
}
