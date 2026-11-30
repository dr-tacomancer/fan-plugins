/**
 * Validate every `fan` block of a note and map the results to note positions.
 *
 * @remarks
 * Shared by the editor's lint, its highlighting and the FAN panel, so they always agree. Pure:
 * the caller says whether the note is an argument note (from its `type` property), since only
 * argument notes must hold a single argument (`FAN-atomic`, ADR-0001). For an argument note the
 * caller can also pass what the research index knows: the labels and bindings the note inherits
 * from its parents, and the checks that need the vault (`FAN-link`, findings). Those apply to the
 * note's first block, which holds its argument.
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
import type { DevelopFix, Fix, ResearchDiagnostic, Scope } from "research-core";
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
  /** The quick fix in note offsets; undefined when there is none. */
  fix?: TextEdit;
  /** The fix's button text, such as `Wrap in < >`; set whenever `fix` is. */
  fixLabel?: string;
  /** A fix that creates a sub-argument for a premise instead of editing; undefined when none. */
  develop?: DevelopFix;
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

/** What the research index contributes to checking an argument note. */
export interface NoteResearch {
  /** The labels and bindings the note inherits from its parent chain. */
  scope: Scope;
  /** The index's checks of the note's argument, with offsets into the block's text. */
  check: (doc: FanDocument) => ResearchDiagnostic[];
}

/** Options for {@link checkNote}. */
export interface CheckNoteOptions {
  /** True for a note with `type: argument`, which must hold one argument. */
  isArgumentNote: boolean;
  /** For an argument note the index knows: its scope and the index's checks; optional. */
  research?: NoteResearch;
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
  "FAN-link": "Note links",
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
  const research = options.research;
  const blocks = findFanFences(markdown).map((fence, i) => ({
    fence,
    doc:
      i === 0 && research
        ? parse(fence.text, {
            externalLabels: research.scope.labels,
            externalBindings: research.scope.bindings,
          })
        : parse(fence.text),
  }));
  const atomic = options.isArgumentNote ? checkAtomic(blocks.map((b) => b.doc)) : [];
  const lineStarts = lineStartOffsets(markdown);

  const diagnostics: NoteDiagnostic[] = blocks.flatMap(({ fence, doc }, i) => {
    const fromIndex: ResearchDiagnostic[] = i === 0 && research ? research.check(doc) : [];
    return [...doc.diagnostics, ...(atomic[i] ?? []), ...fromIndex].map((d) => {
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
      const develop = (d as ResearchDiagnostic).develop;
      if (develop) out.develop = { ...develop };
      const wrap = wrapTermFix(doc, d, i === 0 && research ? research.scope.bindings : []);
      const fix: Fix | undefined =
        (d as ResearchDiagnostic).fix ?? (wrap && { label: "Wrap in < >", edit: wrap });
      if (fix) {
        out.fix = {
          ...fix.edit,
          from: fence.from + fix.edit.from,
          to: fence.from + fix.edit.to,
        };
        out.fixLabel = fix.label;
      }
      return out;
    });
  });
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
