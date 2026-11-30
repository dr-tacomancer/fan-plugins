/**
 * Types for parsed FAN 2023 text.
 *
 * @remarks
 * The parser keeps every block exactly as written (including invalid ones) in
 * {@link FanDocument.blocks}, so the formatter can reproduce any input without losing text. The
 * {@link Argument} fields (`conclusion`, `reasoning`, `premises`, …) are a derived, convenient view
 * of those blocks. Span offsets are UTF-16 code-unit offsets into the original text, so editors
 * can map them straight back to positions.
 */

/** A half-open range `[start, end)` of character offsets into the parsed text. */
export interface Span {
  /** Offset of the first character. */
  start: number;
  /** Offset just past the last character. */
  end: number;
}

/**
 * Reasoning strength (Rule C.b): `required` is deductive, `justified` is non-deductive.
 */
export type Strength = "justified" | "required";

/** The keyphrases of Rule 3, plus `end`, as the kind of block each one opens. */
export type KeyphraseKind =
  /** `believing`: opens a conclusion block. */
  | "believing"
  /** `is justified by applying` / `is required by applying`: an explicit reasoning block. */
  | "explicit-reasoning"
  /** `to these premises`: a premise block. */
  | "premises"
  /** `is justified by these premises` / `is required by these premises`: implicit reasoning. */
  | "implicit-reasoning"
  /** `with`: a binding block. */
  | "with"
  /** `unless`: a defeater block. */
  | "unless"
  /** `end`: closes the current block. */
  | "end";

/** A `%` comment, running to the end of its line. */
export interface Comment {
  /** Everything after the `%`, with trailing whitespace removed (leading spaces kept). */
  text: string;
  /** From the `%` to the end of the comment text. */
  span: Span;
  /** True when the comment follows a chunk or keyphrase on the same line. */
  trailing: boolean;
}

/** A keyphrase chunk that opens a block. */
export interface Heading {
  /** The kind of block this keyphrase opens. */
  kind: KeyphraseKind;
  /** For reasoning keyphrases, the strength they state; undefined for every other kind. */
  strength?: Strength;
  /** The whole chunk as written, including any ignored text after the keyphrase. */
  text: string;
  /** The span of the chunk (without any trailing comment). */
  span: Span;
}

/** A non-keyphrase chunk: a conclusion, reasoning statement, premise, binding or defeater. */
export interface Chunk {
  /** The chunk's content without its label. Continuation lines are joined with one space. */
  text: string;
  /** The chunk exactly as written (label included, continuations joined), used by the formatter. */
  source: string;
  /** The label from a trailing `{…}`, trimmed; undefined if there is none (Rule 7). */
  label?: string;
  /** Set when the whole chunk is just `{label}`: a reference to another chunk (TM Example 42). */
  ref?: string;
  /** Bound terms marked with `<term>` or `/term/` (Rule 5), case-folded, whitespace collapsed. */
  terms: string[];
  /** The span of the chunk (without any trailing comment). */
  span: Span;
}

/** One chunk of a binding block, split at its first colon (Rule 4.d). */
export interface Binding {
  /** The bound term (left of the colon, without `< >` or `/ /`), case-folded. */
  term: string;
  /** The text right of the colon, trimmed. */
  value: string;
  /**
   * The Rule D relationship, when a reviewer has classified it. The parser never sets it, since
   * Rule D is a semantic rule.
   */
  kind?: "definition" | "name" | "reference";
  /** The span of the binding chunk. */
  span: Span;
}

/**
 * A block: a heading keyphrase and the chunks after it, up to the next keyphrase.
 *
 * @remarks
 * Chunks that come before any keyphrase form a block with no heading (always invalid). Chunks
 * after `end` stay in the `end` block (also invalid).
 */
export interface Block {
  /** The keyphrase that opens the block; undefined for chunks before any keyphrase. */
  heading?: Heading;
  /** The non-keyphrase chunks of the block, in order. */
  chunks: Chunk[];
  /** From the heading (or first chunk) to the end of the last chunk. */
  span: Span;
}

/** The reasoning of an argument: an explicit statement, or implicit in the premises. */
export type Reasoning =
  | {
      /** An explicit reasoning block (`is … by applying`). */
      kind: "explicit";
      /** Deductive (`required`) or not (`justified`). */
      strength: Strength;
      /** The reasoning statement; undefined when the block is empty (invalid). */
      text?: Chunk;
    }
  | {
      /** An implicit reasoning block (`is … by these premises`). */
      kind: "implicit";
      /** Deductive (`required`) or not (`justified`). */
      strength: Strength;
    };

/** One atomic FAN argument: everything from a `believing` up to the next one. */
export interface Argument {
  /** The conclusion chunk; undefined when the conclusion block is empty (invalid). */
  conclusion?: Chunk;
  /** The first reasoning block; undefined when the argument has none (invalid). */
  reasoning?: Reasoning;
  /** The premises: the premise block after explicit reasoning, or the implicit block's chunks. */
  premises: Chunk[];
  /** All bindings from the argument's binding blocks. */
  bindings: Binding[];
  /** All defeaters from the argument's defeater blocks. */
  defeaters: Chunk[];
  /**
   * The argument's comments: those inside it, plus any comment lines directly above its
   * `believing`. Includes plugin annotations such as `% addresses {D2}`.
   */
  comments: Comment[];
  /** The argument's blocks as written, starting with its conclusion block. */
  blocks: Block[];
  /** From the `believing` keyphrase to the end of the argument's last chunk or keyphrase. */
  span: Span;
}

/** How serious a diagnostic is. */
export type Severity = "error" | "warning" | "hint";

/**
 * Stable diagnostic codes (`docs/implementation-plan.md` §3.3). `validate` emits the codes for
 * FAN's syntax rules and `FAN-ref`; `checkAtomic` emits `FAN-atomic` for the host to apply to
 * argument notes; `research-core` adds the codes that need the research index (`FAN-link`, and
 * `FAN-ref` for findings).
 */
export type DiagnosticCode =
  | "FAN-4a"
  | "FAN-4b"
  | "FAN-4c"
  | "FAN-4d"
  | "FAN-4e"
  | "FAN-5"
  | "FAN-6"
  | "FAN-7"
  | "FAN-E"
  | "FAN-ref"
  | "FAN-link"
  | "FAN-atomic";

/** A problem found in FAN text. */
export interface Diagnostic {
  /** The stable code of the rule that was broken. */
  code: DiagnosticCode;
  /**
   * Errors break a syntax rule; warnings flag likely mistakes (Rule 5's common-sense checks);
   * hints are suggestions the plugin may add (such as syncing a conclusion to its claim).
   */
  severity: Severity;
  /** A one-sentence explanation for the author. */
  message: string;
  /** The text the problem is about. */
  span: Span;
}

/** A parsed FAN document: zero or more arguments, optionally preceded by bindings (Rule 6). */
export interface FanDocument {
  /** The text that was parsed. */
  text: string;
  /** Every block in source order, including leading bindings and invalid blocks. */
  blocks: Block[];
  /** Every comment in source order. */
  comments: Comment[];
  /** Bindings from binding blocks before the first argument. */
  leadingBindings: Binding[];
  /** The arguments, in source order. */
  arguments: Argument[];
  /** Problems found by `validate`, using the options passed to `parse`. */
  diagnostics: Diagnostic[];
}
