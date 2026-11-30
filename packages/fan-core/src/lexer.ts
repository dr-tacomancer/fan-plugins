/**
 * The FAN lexer: splits text into chunks and comments (Rules 1–3, 5, 7).
 *
 * @remarks
 * In plain text a chunk is one line; a line ending in `\` continues into the next (Rule 2).
 * A `%` that starts a line or follows whitespace begins a comment running to the end of the line.
 * The TM uses `%` comments (Examples 31 and 37) without a numbered rule for them; requiring the
 * whitespace keeps percentages such as `>40%` in chunk text.
 */
import type { Binding, Comment, KeyphraseKind, Span, Strength } from "./ast";

/** A chunk as the lexer sees it, before labels and keyphrases are interpreted. */
export interface LexedChunk {
  /** The chunk's text: continuation lines trimmed and joined with one space. */
  text: string;
  /** From the first non-space character to the end of the text on the chunk's last line. */
  span: Span;
  /** A comment on the chunk's last line, if any. */
  comment?: Comment;
}

/** The output of {@link lex}. */
export interface LexResult {
  /** All chunks, in order. */
  chunks: LexedChunk[];
  /** All comments, in order (trailing ones included). */
  comments: Comment[];
}

/** A keyphrase found at the start of a chunk. */
export interface KeyphraseMatch {
  /** The kind of block the keyphrase opens. */
  kind: KeyphraseKind;
  /** The strength stated by a reasoning keyphrase; undefined for other kinds. */
  strength?: Strength;
  /** How many characters of the chunk the keyphrase covers. */
  length: number;
}

/** A keyphrase and what it means. */
interface KeyphraseSpec {
  /** The keyphrase's words, separated by single spaces. */
  words: string;
  /** The kind of block it opens. */
  kind: KeyphraseKind;
  /** The strength it states, for reasoning keyphrases. */
  strength?: Strength;
}

/** The keyphrases of Rule 3 plus `end`, longest first so that the longest match wins. */
const KEYPHRASES: readonly KeyphraseSpec[] = [
  { words: "is justified by these premises", kind: "implicit-reasoning", strength: "justified" },
  { words: "is required by these premises", kind: "implicit-reasoning", strength: "required" },
  { words: "is justified by applying", kind: "explicit-reasoning", strength: "justified" },
  { words: "is required by applying", kind: "explicit-reasoning", strength: "required" },
  { words: "to these premises", kind: "premises" },
  { words: "believing", kind: "believing" },
  { words: "unless", kind: "unless" },
  { words: "with", kind: "with" },
  { words: "end", kind: "end" },
];

/**
 * Each keyphrase as a regex: any whitespace between words, and not followed by a letter, digit,
 * hyphen or apostrophe, so `end-to-end` and `with's` are ordinary words.
 */
const KEYPHRASE_PATTERNS = KEYPHRASES.map((k) => ({
  ...k,
  pattern: new RegExp(`^${k.words.split(" ").join("\\s+")}(?![\\p{L}\\p{N}_\\-'’])`, "iu"),
}));

/**
 * Find the keyphrase a chunk starts with (Rules 1 and 3).
 *
 * @remarks
 * Matching is case-insensitive and only at the start of the chunk. A keyphrase must end at a word
 * boundary (not followed by a letter, digit, hyphen or apostrophe), so `Without`, `Endangered`
 * and `end-to-end` are not keyphrases, while `END of an era` is.
 *
 * @param chunkText - The chunk's text, without leading whitespace.
 * @returns The match, or undefined if the chunk is not a keyphrase chunk.
 *
 * @example
 * ```ts
 * matchKeyphrase("with these bindings"); // { kind: "with", length: 4 }
 * ```
 */
export function matchKeyphrase(chunkText: string): KeyphraseMatch | undefined {
  for (const k of KEYPHRASE_PATTERNS) {
    const m = k.pattern.exec(chunkText);
    if (m) {
      return k.strength === undefined
        ? { kind: k.kind, length: m[0].length }
        : { kind: k.kind, strength: k.strength, length: m[0].length };
    }
  }
  return undefined;
}

/** A physical line split at its comment. */
interface LineParts {
  /** The text before the comment (the whole line if there is none). */
  code: string;
  /** The offset of the `%` in the line, or -1 if there is no comment. */
  commentAt: number;
}

/**
 * Split a line into its code part and an optional comment.
 *
 * @param line - One physical line, without its newline.
 * @returns The code before the comment and the comment's offset in the line (or -1).
 */
function splitComment(line: string): LineParts {
  for (let i = 0; i < line.length; i++) {
    if (line[i] === "%" && (i === 0 || /\s/.test(line[i - 1] ?? ""))) {
      return { code: line.slice(0, i), commentAt: i };
    }
  }
  return { code: line, commentAt: -1 };
}

/** A chunk still being read across continuation lines. */
interface PendingChunk {
  /** The trimmed text of each line so far, without backslashes. */
  parts: string[];
  /** The offset of the chunk's first character. */
  start: number;
}

/**
 * Split FAN text into chunks and comments (Rule 2).
 *
 * @remarks
 * Blank lines separate nothing and are skipped. A backslash at the end of a line's code part
 * (before any comment) joins the next line into the same chunk; the joined pieces are trimmed and
 * separated by one space. A comment ends a chunk, so a backslash inside a comment does nothing.
 *
 * @param text - FAN text, for example the body of a `fan` code block.
 * @returns The chunks and comments, each with spans into `text`.
 *
 * @example
 * ```ts
 * lex("Believing\n  Socrates is mortal % classic").chunks.map((c) => c.text);
 * // ["Believing", "Socrates is mortal"]
 * ```
 */
export function lex(text: string): LexResult {
  const chunks: LexedChunk[] = [];
  const comments: Comment[] = [];
  let pending: PendingChunk | undefined;
  let lineStart = 0;

  for (const line of text.split("\n")) {
    // Tolerate CRLF line endings: drop the \r but keep offsets counting it.
    const body = line.endsWith("\r") ? line.slice(0, -1) : line;
    const { code, commentAt } = splitComment(body);
    let comment: Comment | undefined;
    if (commentAt >= 0) {
      const raw = body.slice(commentAt + 1).trimEnd();
      const trailing = code.trim() !== "" || pending !== undefined;
      comment = {
        text: raw,
        span: { start: lineStart + commentAt, end: lineStart + commentAt + 1 + raw.length },
        trailing,
      };
      comments.push(comment);
    }

    const trimmedEnd = code.trimEnd();
    const leading = trimmedEnd.length - trimmedEnd.trimStart().length;
    const content = trimmedEnd.trimStart();
    const continues = comment === undefined && content.endsWith("\\");
    const piece = continues ? content.slice(0, -1).trim() : content;

    if (pending === undefined && content !== "") {
      pending = { parts: [], start: lineStart + leading };
    }
    if (pending !== undefined) {
      if (piece !== "") pending.parts.push(piece);
      if (!continues) {
        const chunk: LexedChunk = {
          text: pending.parts.join(" "),
          span: { start: pending.start, end: lineStart + trimmedEnd.length },
        };
        if (comment !== undefined) chunk.comment = comment;
        if (chunk.text !== "") chunks.push(chunk);
        pending = undefined;
      }
    }
    lineStart += line.length + 1;
  }
  if (pending !== undefined && pending.parts.length > 0) {
    // A backslash on the last line continues into nothing: end the chunk there.
    chunks.push({
      text: pending.parts.join(" "),
      span: { start: pending.start, end: text.length },
    });
  }
  return { chunks, comments };
}

/** The result of {@link splitLabel}. */
export interface LabelSplit {
  /** The chunk text without its label; for a reference, the whole chunk. */
  text: string;
  /** The trimmed label, if the chunk ends with a non-empty `{…}` after other text. */
  label?: string;
  /** The trimmed label, if the chunk is nothing but `{…}`. */
  ref?: string;
  /** True if the chunk ends with an empty label `{}` (invalid by Rule 7). */
  emptyLabel?: true;
}

/**
 * Separate a chunk's trailing label from its text (Rule 7).
 *
 * @remarks
 * A label is a trailing `{…}` whose content has no braces. A chunk that is only `{…}` is a
 * reference to the chunk carrying that label. An empty `{}` is reported through `emptyLabel` and
 * removed from the text.
 *
 * @param chunkText - The chunk's text (without comment).
 * @returns The text, and the label, reference or empty-label flag when present.
 *
 * @example
 * ```ts
 * splitLabel("All men are mortal{P1}"); // { text: "All men are mortal", label: "P1" }
 * ```
 */
export function splitLabel(chunkText: string): LabelSplit {
  const m = /\{([^{}]*)\}\s*$/.exec(chunkText);
  if (!m) return { text: chunkText };
  const inner = (m[1] ?? "").trim();
  const before = chunkText.slice(0, m.index).trimEnd();
  if (inner === "") return { text: before, emptyLabel: true };
  if (before === "") return { text: chunkText.trim(), ref: inner };
  return { text: before, label: inner };
}

/**
 * Normalise a label for comparison: FAN is case-insensitive (Rule 1), and runs of whitespace
 * inside a label are treated as one space.
 *
 * @param label - A label as written, without braces.
 * @returns The comparison key.
 */
export function labelKey(label: string): string {
  return normalizeTerm(label);
}

/**
 * Normalise a bound term for comparison: case-folded, trimmed, whitespace runs collapsed.
 *
 * @param term - A term as written, without `< >` or `/ /`.
 * @returns The comparison key.
 */
export function normalizeTerm(term: string): string {
  return term.trim().replace(/\s+/g, " ").toLowerCase();
}

/** A term marked as bound in chunk text (Rule 5). */
export interface MarkedTerm {
  /** The normalised term (see {@link normalizeTerm}). */
  term: string;
  /** Offset of the opening `<` or `/` in the text. */
  start: number;
  /** Offset just past the closing `>` or `/`. */
  end: number;
}

/** `<term>`: no whitespace just inside the brackets, so `1 < 2 and 3 > 2` is not a term. */
const ANGLE_TERM = /<([^<>\s](?:[^<>]*[^<>\s])?)>/gu;

/**
 * `/term/`: the opening slash starts the text or follows whitespace or an opening bracket or
 * quote, and the closing slash ends the text or precedes whitespace or punctuation. This keeps
 * URLs, `and/or` and `3/4/5` out.
 */
const SLASH_TERM = /(?<=^|[\s(“"‘'])\/([^/\s](?:[^/]*[^/\s])?)\/(?=$|[\s.,;:!?)”"’'])/gu;

/**
 * Find the bound terms marked in a chunk (Rule 5): `<term>` or `/term/`.
 *
 * @param text - Chunk text.
 * @returns The marked terms in order of appearance, with their offsets in `text`.
 *
 * @example
 * ```ts
 * markedTerms("Sam is <eligible>"); // [{ term: "eligible", start: 7, end: 17 }]
 * ```
 */
export function markedTerms(text: string): MarkedTerm[] {
  const found: MarkedTerm[] = [];
  for (const re of [ANGLE_TERM, SLASH_TERM]) {
    for (const m of text.matchAll(re)) {
      found.push({ term: normalizeTerm(m[1] ?? ""), start: m.index, end: m.index + m[0].length });
    }
  }
  return found.sort((a, b) => a.start - b.start);
}

/**
 * Split a binding chunk at its first colon (Rule 4.d), unwrapping a marked left-hand side.
 *
 * @param text - The chunk text, without label.
 * @returns The term and value, or undefined if either side is empty or there is no colon.
 *
 * @example
 * ```ts
 * splitBinding("<eligible> : meets the criteria"); // { term: "eligible", value: "meets the criteria" }
 * ```
 */
export function splitBinding(text: string): Pick<Binding, "term" | "value"> | undefined {
  // A marked left-hand side may itself contain a colon (`<a:b> : c`), so look after it.
  const marked = /^\s*(?:<[^<>]*>|\/[^/]*\/)/.exec(text);
  const colon = text.indexOf(":", marked ? marked[0].length : 0);
  if (colon < 0) return undefined;
  const lhs = text.slice(0, colon).trim();
  const value = text.slice(colon + 1).trim();
  const unwrapped = /^<(.+)>$|^\/(.+)\/$/.exec(lhs);
  const term = normalizeTerm(unwrapped ? (unwrapped[1] ?? unwrapped[2] ?? "") : lhs);
  if (term === "" || value === "") return undefined;
  return { term, value };
}

/**
 * The default finding-label test: a label starting with `f-`, in any case (ADR-0002).
 *
 * @param label - A label, without braces.
 * @returns True if the label is a finding label.
 */
export function isFindingLabelDefault(label: string): boolean {
  return /^f-/i.test(label.trim());
}
