/**
 * Validate every `fan` block of a note and map the results to note positions.
 *
 * @remarks
 * Shared by the editor's lint, its highlighting and the FAN panel, so they always agree. Pure:
 * the caller says whether the note is an argument note (from its `type` property), since only
 * argument notes must hold a single argument (`FAN-atomic`, ADR-0001).
 */
import {
  checkAtomic,
  parse,
  wrapTermFix,
  type DiagnosticCode,
  type FanDocument,
  type Severity,
  type TextEdit,
} from "fan-core";
import { findFanFences, type FanFence } from "./fences";

/** One `fan` block of a note, parsed. */
export interface NoteBlock {
  /** Where the block's body is in the note. */
  fence: FanFence;
  /** The parsed body; its spans are relative to `fence.from`. */
  doc: FanDocument;
}

/** A diagnostic placed in the note. */
export interface NoteDiagnostic {
  /** The stable diagnostic code. */
  code: DiagnosticCode;
  /** How serious it is. */
  severity: Severity;
  /** A one-sentence explanation. */
  message: string;
  /** Note offset of the first character the diagnostic is about. */
  from: number;
  /** Note offset just past the last character. */
  to: number;
  /** The 1-based line of `from` in the note. */
  line: number;
  /** A short name of the broken rule for the panel, such as "Rule 5". */
  rule: string;
  /** The "wrap in angle brackets" fix in note offsets; undefined when it doesn't apply. */
  fix?: TextEdit;
}

/** The result of {@link checkNote}. */
export interface NoteCheck {
  /** Each `fan` block, in order. */
  blocks: NoteBlock[];
  /** All diagnostics in the note, sorted by position. */
  diagnostics: NoteDiagnostic[];
  /** How many arguments the note's blocks hold in total. */
  argumentCount: number;
}

/** Options for {@link checkNote}. */
export interface CheckNoteOptions {
  /** True for a note with `type: argument`, which must hold one argument. */
  isArgumentNote: boolean;
}

/** Short rule names for the panel, keyed by diagnostic code. */
const RULES: Record<DiagnosticCode, string> = {
  "FAN-4a": "Rule 4.a",
  "FAN-4b": "Rule 4.b",
  "FAN-4c": "Rule 4.c",
  "FAN-4d": "Rule 4.d",
  "FAN-4e": "Rule 4.e",
  "FAN-5": "Rule 5",
  "FAN-6": "Rule 6",
  "FAN-7": "Rule 7",
  "FAN-E": "Rule E",
  "FAN-ref": "Labels",
  "FAN-atomic": "One argument per note",
};

/**
 * Parse and validate each `fan` block of a note.
 *
 * @param markdown - The note's full text.
 * @param options - What kind of note it is.
 * @returns The blocks, their diagnostics in note offsets, and the argument count.
 *
 * @example
 * ```ts
 * const { diagnostics } = checkNote(editor.getValue(), { isArgumentNote: true });
 * ```
 */
export function checkNote(markdown: string, options: CheckNoteOptions): NoteCheck {
  const blocks = findFanFences(markdown).map((fence) => ({ fence, doc: parse(fence.text) }));
  const atomic = options.isArgumentNote ? checkAtomic(blocks.map((b) => b.doc)) : [];
  const lineStarts = lineStartOffsets(markdown);

  const diagnostics: NoteDiagnostic[] = blocks.flatMap(({ fence, doc }, i) =>
    [...doc.diagnostics, ...(atomic[i] ?? [])].map((d) => {
      const from = fence.from + d.span.start;
      const out: NoteDiagnostic = {
        code: d.code,
        severity: d.severity,
        message: d.message,
        from,
        to: fence.from + d.span.end,
        line: lineOf(lineStarts, from),
        rule: RULES[d.code],
      };
      const fix = wrapTermFix(doc, d);
      if (fix) out.fix = { ...fix, from: fence.from + fix.from, to: fence.from + fix.to };
      return out;
    }),
  );
  diagnostics.sort((a, b) => a.from - b.from || a.to - b.to);
  const argumentCount = blocks.reduce((n, b) => n + b.doc.arguments.length, 0);
  return { blocks, diagnostics, argumentCount };
}

/**
 * The offset at which each line of a text starts.
 *
 * @param text - The text.
 * @returns Offsets in increasing order; the first is 0.
 */
function lineStartOffsets(text: string): number[] {
  const starts = [0];
  for (let i = text.indexOf("\n"); i >= 0; i = text.indexOf("\n", i + 1)) starts.push(i + 1);
  return starts;
}

/**
 * The 1-based line containing an offset, by binary search.
 *
 * @param starts - Line start offsets from {@link lineStartOffsets}.
 * @param offset - An offset into the text.
 * @returns The line number.
 */
function lineOf(starts: readonly number[], offset: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((starts[mid] ?? 0) <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}
