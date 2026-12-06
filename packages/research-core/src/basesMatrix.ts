/**
 * Host-neutral model of the Bases view of the evidence matrix (ADR-0006): the host's saved view
 * supplies the source rows, grouped and ordered, and the matrix model supplies the claim columns,
 * cells and evidence balances.
 */
import {
  matrixModel,
  NO_CLAIMS_MESSAGE,
  NO_EVIDENCE_MESSAGE,
  type MatrixModel,
  type MatrixOptions,
  type MatrixRow,
} from "./matrix";
import type { ResearchIndex } from "./ResearchIndex";
import type { NoteId } from "./types";

/** One group of the Base's results. */
export interface BasesGroup {
  /** The value the group shares; undefined for notes without one, or when the Base isn't grouped. */
  value?: string;
  /** The group's note ids in the Base's order, of any kind of note. */
  notes: readonly NoteId[];
}

/** What {@link basesMatrixModel} needs from the host's view. */
export interface BasesMatrixInput extends MatrixOptions {
  /** The note the Base is embedded in; undefined or any other text when there is none. */
  embeddingNote?: NoteId;
  /** The question picked in the view options; undefined or empty for no pick. */
  pickedQuestion?: NoteId;
  /** The Base's results, one entry per group; a single group without a value when ungrouped. */
  groups: readonly BasesGroup[];
  /** Whether the Base is grouped; the groups alone can't say when no note has a value. */
  grouped: boolean;
  /** Whether the Base has a sort set. */
  sorted: boolean;
}

/** A run of rows the Bases view draws together. */
export interface BasesMatrixSection {
  /** For example "evaluation (2)" or "None (1)"; undefined when the Base isn't grouped. */
  heading?: string;
  /** The group's rows; never empty. */
  rows: MatrixRow[];
}

/** What the Bases view shows: one message, or a matrix. */
export type BasesMatrixModel =
  | {
      /** Only a message is shown. */
      kind: "message";
      /** The message. */
      message: string;
    }
  | {
      /** A matrix is shown. */
      kind: "matrix";
      /** The tab's matrix without its rows, which are in `groups`. */
      matrix: Omit<MatrixModel, "rows">;
      /** The rows of the sources in the Base's results, split into the Base's groups. */
      groups: BasesMatrixSection[];
      /** "n of m sources shown"; undefined when no row is shown. */
      countLine?: string;
      /** Why no row is shown; undefined when one is. */
      emptyMessage?: string;
    };

/** The message when neither a pick nor the embedding note gives a research question. */
const NO_QUESTION =
  "No research question: embed this Base in one, or pick one in the view options.";

/**
 * Build what the Bases view of the evidence matrix shows.
 *
 * @param index - The research index.
 * @param input - The view's question, results, sort state and weight scale.
 * @returns A message when there is no question to show, otherwise the matrix.
 *
 * @example
 * ```ts
 * const shown = basesMatrixModel(index, {
 *   embeddingNote: "Research Questions/Q.md",
 *   groups: [{ notes: ["Sources/lee.md"] }],
 *   grouped: false,
 *   sorted: false,
 * });
 * ```
 */
export function basesMatrixModel(index: ResearchIndex, input: BasesMatrixInput): BasesMatrixModel {
  // A pick never falls back, so a renamed question can't silently show another one's evidence.
  const picked = input.pickedQuestion || undefined;
  const question = picked ?? input.embeddingNote;
  const matrix = question === undefined ? undefined : matrixModel(index, question, input);
  if (!matrix) {
    return {
      kind: "message",
      message:
        picked === undefined
          ? NO_QUESTION
          : `The question set in the view options (${picked}) is not a research question.`,
    };
  }
  const { rows: linked, ...rest } = matrix;
  const groups = sectionsOf(linked, input);
  const rows = groups.flatMap((group) => group.rows);
  const shown: BasesMatrixModel = { kind: "matrix", matrix: rest, groups };
  const total = linked.length;
  if (matrix.columns.length === 0) shown.emptyMessage = NO_CLAIMS_MESSAGE;
  else if (total === 0) shown.emptyMessage = NO_EVIDENCE_MESSAGE;
  else if (rows.length === 0) shown.emptyMessage = noneShownMessage(total);
  else shown.countLine = `${rows.length} of ${total} ${total === 1 ? "source" : "sources"} shown`;
  return shown;
}

/**
 * Split the linked sources among the results into the Base's groups, dropping empty groups.
 *
 * @param linked - Every linked source's row, in the tab's order.
 * @param input - The results, and whether the Base is grouped and sorted.
 * @returns The sections, in the Base's group order.
 */
function sectionsOf(linked: MatrixRow[], input: BasesMatrixInput): BasesMatrixSection[] {
  const byId = new Map(linked.map((row) => [row.id, row]));
  const order = new Map(linked.map((row, i) => [row.id, i]));
  const seen = new Set<NoteId>();
  return input.groups.flatMap((group) => {
    const rows = group.notes.flatMap((id) => {
      const row = byId.get(id);
      if (!row || seen.has(id)) return [];
      seen.add(id);
      return [row];
    });
    if (rows.length === 0) return [];
    if (!input.sorted) rows.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
    return [
      input.grouped ? { heading: `${group.value ?? "None"} (${rows.length})`, rows } : { rows },
    ];
  });
}

/**
 * The message for results that hold none of the linked sources.
 *
 * @param total - How many sources are linked; at least 1.
 * @returns The message.
 */
function noneShownMessage(total: number): string {
  return total === 1
    ? "The 1 linked source is not in this Base's results."
    : `None of the ${total} linked sources are in this Base's results.`;
}
