/**
 * Host-neutral display model for the evidence matrix (`docs/implementation-plan.md` §5.2,
 * mockup 4): a research question's sources as rows, its claims as columns, and the stances of
 * each source's evidence links to each claim as chips.
 *
 * @remarks
 * Like the dashboard and tracker models in `views.ts`, it turns the index's lookups into what a
 * view shows, so every host draws the same grid. It refers to notes by id only. Each cell carries
 * an accessible label, and `matrixNeighbour` gives the cell an arrow key moves to.
 * `cellDetailModel` describes the evidence behind one selected cell. `questionsForNote` picks
 * which question's matrix a command opens from the active note.
 */
import { balanceOf } from "./analysis";
import { compare } from "./compare";
import type { CitingArgument, ResearchIndex } from "./ResearchIndex";
import {
  DEFAULT_WEIGHTS,
  isEvaluation,
  STANCES,
  type NoteId,
  type Source,
  type Stance,
} from "./types";
import type { ActionButton, EvidenceLinkRef } from "./views";

/** What a matrix view says when the question has no claims. */
export const NO_CLAIMS_MESSAGE = "No claims serve this question yet.";

/** What a matrix view says when none of the question's claims has an evidence link. */
export const NO_EVIDENCE_MESSAGE = "No source has an evidence link to these claims yet.";

/** Options for {@link matrixModel}. */
export interface MatrixOptions {
  /**
   * The weight scale, weakest first; defaults to `DEFAULT_WEIGHTS`. Pass the scale the index was
   * loaded with, so balances and weight positions match the dashboard's.
   */
  weights?: readonly string[];
}

/** One claim column of the matrix. */
export interface MatrixColumn {
  /** The claim note. */
  id: NoteId;
  /** Its title. */
  title: string;
  /** Supporting weight: the sum of its `supports` evidence links' 1-based weight positions. */
  supporting: number;
  /** Contradicting weight: the same sum over its `contradicts` evidence links. */
  contradicting: number;
}

/** The evidence links of one stance in one cell. */
export interface MatrixChip {
  /** The stance of the evidence links. */
  stance: Stance;
  /** How many evidence links it stands for; at least 1. */
  count: number;
  /**
   * The evidence link's weight as its 1-based position in the scale (1 to `scaleSize`); only
   * set when `count` is 1, so several evidence links never look like one merged figure.
   */
  weight?: number;
}

/** One source × claim cell. */
export interface MatrixCell {
  /** The claim of the cell's column. */
  claim: NoteId;
  /**
   * One chip per distinct stance, ordered supports, contradicts, qualifies, related; empty when
   * the source has no evidence link to the claim.
   */
  chips: MatrixChip[];
  /**
   * What a screen reader announces for the cell: the citekey, the claim title and each evidence
   * link's stance and weight as written, in chip order, e.g.
   * "lee2025 × Preserves recall: supports, strong; contradicts, moderate", or
   * "lee2025 × Preserves recall: no evidence" for an empty cell.
   */
  label: string;
}

/** One source row of the matrix. */
export interface MatrixRow {
  /** The source note. */
  id: NoteId;
  /** Its citekey. */
  citekey: string;
  /** Its `quality` exactly as written, or "—" when it has none. */
  quality: string;
  /** True for an evaluation (`source-type: evaluation`). */
  evaluation: boolean;
  /** One cell per column, in column order. */
  cells: MatrixCell[];
}

/** Everything the evidence matrix shows for one question. */
export interface MatrixModel {
  /** The question. */
  question: {
    /** Its note. */
    id: NoteId;
    /** Its title. */
    title: string;
  };
  /** The number of weights in the scale, the most pips a chip can show. */
  scaleSize: number;
  /** The question's claims, in its claim order (by id), including claims with no evidence. */
  columns: MatrixColumn[];
  /**
   * Sources with at least one evidence link to one of the question's claims: published sources
   * by year then citekey, missing years last, then evaluations ordered the same way.
   */
  rows: MatrixRow[];
}

/** A source linked to the question's claims, with the weight positions of its links. */
interface LinkedSource {
  /** The source. */
  source: Source;
  /** The evidence links per claim, then per stance, in written order. */
  byClaim: Map<NoteId, Map<Stance, EvidenceLinkWeight[]>>;
}

/** One evidence link's weight, as written and as a scale position. */
interface EvidenceLinkWeight {
  /** The weight as written. */
  written: string;
  /** Its 1-based position in the scale; 0 when the scale doesn't hold it. */
  position: number;
}

/**
 * Build the evidence matrix of a research question.
 *
 * @param index - The research index.
 * @param questionId - The question note.
 * @param options - The weight scale.
 * @returns The model, or undefined when the note isn't a research question.
 *
 * @example
 * ```ts
 * const model = matrixModel(index, "Research Questions/Q.md", { weights: settings.weights });
 * ```
 */
export function matrixModel(
  index: ResearchIndex,
  questionId: NoteId,
  options: MatrixOptions = {},
): MatrixModel | undefined {
  const question = index.note(questionId);
  if (question?.kind !== "research-question") return undefined;
  const weights = options.weights ?? DEFAULT_WEIGHTS;
  const claims = index.claimsOf(questionId);

  const columns: MatrixColumn[] = claims.map((claim) => {
    const balance = balanceOf(index.evidenceFor(claim.id), weights);
    return {
      id: claim.id,
      title: index.title(claim.id) ?? claim.id,
      supporting: balance.supporting,
      contradicting: balance.contradicting,
    };
  });

  const linked = new Map<NoteId, LinkedSource>();
  for (const claim of claims) {
    for (const { link, source } of index.evidenceFor(claim.id)) {
      let entry = linked.get(source.id);
      if (!entry) linked.set(source.id, (entry = { source, byClaim: new Map() }));
      let stances = entry.byClaim.get(claim.id);
      if (!stances) entry.byClaim.set(claim.id, (stances = new Map()));
      const links = stances.get(link.stance) ?? [];
      links.push({ written: link.weight, position: weights.indexOf(link.weight) + 1 });
      stances.set(link.stance, links);
    }
  }

  const rows: MatrixRow[] = [...linked.values()]
    .sort((a, b) => compareSources(a.source, b.source))
    .map(({ source, byClaim }) => ({
      id: source.id,
      citekey: source.citekey,
      quality: source.quality ?? "—",
      evaluation: isEvaluation(source),
      cells: columns.map((column) => {
        const stances = byClaim.get(column.id);
        return {
          claim: column.id,
          chips: chipsOf(stances),
          label: `${source.citekey} × ${column.title}: ${evidenceLinksText(stances)}`,
        };
      }),
    }));

  return {
    question: { id: questionId, title: index.title(questionId) ?? questionId },
    scaleSize: weights.length,
    columns,
    rows,
  };
}

/**
 * Turn one cell's evidence links per stance into chips, in the fixed stance order.
 *
 * @param stances - Evidence link weights per stance; undefined for an empty cell.
 * @returns The chips.
 */
function chipsOf(stances: Map<Stance, EvidenceLinkWeight[]> | undefined): MatrixChip[] {
  if (!stances) return [];
  return STANCES.flatMap((stance) => {
    const links = stances.get(stance);
    if (!links) return [];
    const [only] = links;
    return links.length === 1 && only !== undefined
      ? [{ stance, count: 1, weight: only.position }]
      : [{ stance, count: links.length }];
  });
}

/**
 * The part of a cell's label after the colon: each evidence link's stance and weight as written.
 *
 * @param stances - Evidence link weights per stance; undefined for an empty cell.
 * @returns For example "supports, strong; contradicts, moderate", or "no evidence".
 */
function evidenceLinksText(stances: Map<Stance, EvidenceLinkWeight[]> | undefined): string {
  const parts = STANCES.flatMap((stance) =>
    (stances?.get(stance) ?? []).map((link) => `${stance}, ${link.written}`),
  );
  return parts.length === 0 ? "no evidence" : parts.join("; ");
}

/** A direction an arrow key moves the matrix selection. */
export type MatrixDirection = "up" | "down" | "left" | "right";

/** A matrix cell, named by its source row and claim column. */
export interface MatrixCellRef {
  /** The cell's source note. */
  source: NoteId;
  /** The cell's claim note. */
  claim: NoteId;
}

/** The row and column offsets of one step in each direction. */
const OFFSETS: Record<MatrixDirection, readonly [number, number]> = {
  up: [-1, 0],
  down: [1, 0],
  left: [0, -1],
  right: [0, 1],
};

/**
 * The cell an arrow key moves to from a cell of the matrix.
 *
 * @remarks
 * Up and down change the source row, left and right the claim column. At an edge the cell
 * stays where it is, so a host can always select the result.
 *
 * @param model - The matrix the cell is in.
 * @param at - The cell to move from.
 * @param direction - Which way to move.
 * @returns The neighbouring cell, `at` itself at an edge, or undefined when `at` isn't in
 *   the matrix (for example after its source or claim left the question).
 *
 * @example
 * ```ts
 * const next = matrixNeighbour(model, { source: "Sources/lee.md", claim: "Claims/A.md" }, "down");
 * if (next) select(next.source, next.claim);
 * ```
 */
export function matrixNeighbour(
  model: MatrixModel,
  at: MatrixCellRef,
  direction: MatrixDirection,
): MatrixCellRef | undefined {
  const row = model.rows.findIndex((r) => r.id === at.source);
  const column = model.columns.findIndex((c) => c.id === at.claim);
  if (row < 0 || column < 0) return undefined;
  const [dRow, dColumn] = OFFSETS[direction];
  const source = model.rows[clamp(row + dRow, model.rows.length)]!.id;
  const claim = model.columns[clamp(column + dColumn, model.columns.length)]!.id;
  return { source, claim };
}

/**
 * Keep an index inside `0` to `length - 1`.
 *
 * @param i - The index.
 * @param length - The number of items; at least 1.
 * @returns The clamped index.
 */
function clamp(i: number, length: number): number {
  return Math.min(Math.max(i, 0), length - 1);
}

/**
 * Row order: published sources before evaluations; within each group by year, missing years
 * last, then by citekey. The timeline orders a year's dots the same way.
 *
 * @param a - First source.
 * @param b - Second source.
 * @returns Negative, zero or positive.
 */
export function compareSources(a: Source, b: Source): number {
  const group = Number(isEvaluation(a)) - Number(isEvaluation(b));
  if (group !== 0) return group;
  const year = (a.year ?? Infinity) - (b.year ?? Infinity);
  if (year !== 0 && !Number.isNaN(year)) return year;
  return compare(a.citekey, b.citekey) || compare(a.id, b.id);
}

/** An argument note that cites a finding, for the cell detail. */
export interface CellCitingArgument extends CitingArgument {
  /** The argument note's title. */
  title: string;
  /**
   * The words shown before the title, saying how the argument uses the finding, e.g.
   * "Premise of P1 in" or "Defeater in".
   */
  prefix: string;
}

/** One evidence link of a selected cell, with its finding. */
export interface CellEvidenceLink {
  /** How the finding bears on the claim. */
  stance: Stance;
  /** The weight as written. */
  weight: string;
  /** The weight's 1-based position in the scale; 0 when the scale doesn't hold it. */
  weightPosition: number;
  /** The link's note; undefined when it has none. */
  note?: string;
  /** The finding the link cites. */
  finding: {
    /** Its id. */
    id: string;
    /** Its text. */
    text: string;
    /** Where in the source it is reported; undefined when missing. */
    locator?: string;
  };
  /** The argument notes that cite the finding, ordered by note id; empty when none does. */
  citingArguments: CellCitingArgument[];
  /** The actions offered on this link: "Edit link" and "Remove link". */
  actions: ActionButton[];
}

/** The evidence behind one source × claim cell of the matrix. */
export interface CellDetailModel {
  /** The cell's source. */
  source: {
    /** Its note. */
    id: NoteId;
    /** Its citekey. */
    citekey: string;
  };
  /** The cell's claim. */
  claim: {
    /** Its note. */
    id: NoteId;
    /** Its title. */
    title: string;
  };
  /** The source's evidence links to the claim, in written order; empty for an empty cell. */
  evidenceLinks: CellEvidenceLink[];
  /**
   * The actions offered: "Link evidence" (for this source and claim) on an empty cell, then
   * "Open source note".
   */
  actions: ActionButton[];
}

/**
 * Describe the evidence behind one cell of a question's evidence matrix.
 *
 * @remarks
 * A cell exists when the claim is one of the question's columns and the source one of its rows,
 * that is, when the source has an evidence link to at least one of the question's claims. A host
 * keeps a selection as source + claim and clears it when this returns undefined.
 *
 * @param index - The research index.
 * @param questionId - The question note.
 * @param sourceId - The cell's source note.
 * @param claimId - The cell's claim note.
 * @param options - The weight scale.
 * @returns The detail, or undefined when the cell isn't in the question's matrix.
 *
 * @example
 * ```ts
 * const detail = cellDetailModel(index, "Research Questions/Q.md", "Sources/lee.md", "Claims/A.md");
 * detail?.evidenceLinks.map((l) => l.finding.text);
 * ```
 */
export function cellDetailModel(
  index: ResearchIndex,
  questionId: NoteId,
  sourceId: NoteId,
  claimId: NoteId,
  options: MatrixOptions = {},
): CellDetailModel | undefined {
  if (index.note(questionId)?.kind !== "research-question") return undefined;
  const claims = index.claimsOf(questionId);
  if (!claims.some((c) => c.id === claimId)) return undefined;
  const isRow = claims.some((c) => index.evidenceFor(c.id).some((e) => e.source.id === sourceId));
  const source = index.note(sourceId);
  if (!isRow || source?.kind !== "source") return undefined;
  const weights = options.weights ?? DEFAULT_WEIGHTS;

  const evidenceLinks = index
    .evidenceFor(claimId)
    .filter((e) => e.source.id === sourceId)
    .map(({ link, finding }): CellEvidenceLink => {
      const detail: CellEvidenceLink = {
        stance: link.stance,
        weight: link.weight,
        weightPosition: weights.indexOf(link.weight) + 1,
        finding: { id: finding.id, text: finding.text },
        citingArguments: index.citingArguments(finding.id).map((c) => ({
          ...c,
          title: index.title(c.argument) ?? c.argument,
          prefix: citingPrefix(c),
        })),
        actions: linkActions({ source: sourceId, finding: finding.id, claim: claimId }),
      };
      if (link.note !== undefined) detail.note = link.note;
      if (finding.locator !== undefined) detail.finding.locator = finding.locator;
      return detail;
    });

  return {
    source: { id: sourceId, citekey: source.citekey },
    claim: { id: claimId, title: index.title(claimId) ?? claimId },
    evidenceLinks,
    actions: [
      // Only an empty cell offers a new link: a filled cell's links have their own actions.
      ...(evidenceLinks.length === 0
        ? [
            {
              label: "Link evidence",
              action: { kind: "link-evidence", source: sourceId, claim: claimId } as const,
            },
          ]
        : []),
      { label: "Open source note", action: { kind: "open-note", note: sourceId } },
    ],
  };
}

/**
 * The buttons offered on one evidence link of the cell detail.
 *
 * @param link - The link's source note, finding id and claim note.
 * @returns "Edit link" and "Remove link".
 */
function linkActions(link: EvidenceLinkRef): ActionButton[] {
  return [
    { label: "Edit link", action: { kind: "edit-evidence-link", ...link } },
    { label: "Remove link", action: { kind: "remove-evidence-link", ...link } },
  ];
}

/**
 * The words shown before a citing argument's title.
 *
 * @param citing - How the argument uses the finding.
 * @returns For example "Premise of P1 in", or "Defeater in" when the conclusion has no label.
 */
function citingPrefix(citing: CitingArgument): string {
  const role = citing.role === "premise" ? "Premise" : "Defeater";
  return citing.conclusion === undefined ? `${role} in` : `${role} of ${citing.conclusion} in`;
}

/**
 * The research questions whose evidence matrix fits a note, for `Open evidence matrix`.
 *
 * @remarks
 * A question gives itself; a claim gives the questions it serves; an argument gives the
 * questions of its root's claim; a source gives the questions of the claims its evidence links
 * reach. Only links the index accepted count, so broken links and a duplicate finding's evidence
 * links are ignored. A host opens the matrix directly for exactly one question, asks which one
 * for several, and offers every question for none.
 *
 * @param index - The research index.
 * @param noteId - The active note's id; any id, research note or not.
 * @returns The questions' ids, sorted by id with no repeats; empty for an unattached argument,
 *   a source whose links reach no question, an unrelated note or an unknown id.
 *
 * @example
 * const candidates = questionsForNote(index, "Claims/Sparse attention.md");
 * if (candidates.length === 1) openMatrix(candidates[0]);
 */
export function questionsForNote(index: ResearchIndex, noteId: NoteId): NoteId[] {
  const note = index.note(noteId);
  if (!note) return [];
  let claims: NoteId[];
  switch (note.kind) {
    case "research-question":
      return [note.id];
    case "claim":
      claims = [note.id];
      break;
    case "argument": {
      const root = index.rootOf(note.id);
      const claim = root === undefined ? undefined : index.claimOf(root);
      claims = claim === undefined ? [] : [claim];
      break;
    }
    case "source":
      claims = index
        .claims()
        .filter((c) => index.evidenceFor(c.id).some((e) => e.source.id === note.id))
        .map((c) => c.id);
      break;
  }
  if (claims.length === 0) return [];
  const wanted = new Set(claims);
  // claimsOf holds each resolved `questions` link once, so this needs no link resolution here.
  return index
    .questions()
    .filter((q) => index.claimsOf(q.id).some((c) => wanted.has(c.id)))
    .map((q) => q.id);
}
