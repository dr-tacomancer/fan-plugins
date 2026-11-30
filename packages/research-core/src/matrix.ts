/**
 * Host-neutral display model for the evidence matrix (`docs/implementation-plan.md` §5.2,
 * mockup 4): a research question's sources as rows, its claims as columns, and the stances of
 * each source's evidence links to each claim as chips.
 *
 * @remarks
 * Like the dashboard and tracker models in `views.ts`, it turns the index's lookups into what a
 * view shows, so every host draws the same grid. It refers to notes by id only.
 */
import { balanceOf } from "./analysis";
import { compare } from "./compare";
import type { ResearchIndex } from "./ResearchIndex";
import { DEFAULT_WEIGHTS, STANCES, type NoteId, type Source, type Stance } from "./types";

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
  /** Weight positions (1-based) per claim, then per stance, in written order. */
  byClaim: Map<NoteId, Map<Stance, number[]>>;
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
      const positions = stances.get(link.stance) ?? [];
      positions.push(weights.indexOf(link.weight) + 1);
      stances.set(link.stance, positions);
    }
  }

  const rows: MatrixRow[] = [...linked.values()]
    .sort((a, b) => compareSources(a.source, b.source))
    .map(({ source, byClaim }) => ({
      id: source.id,
      citekey: source.citekey,
      quality: source.quality ?? "—",
      evaluation: isEvaluation(source),
      cells: claims.map((claim) => ({
        claim: claim.id,
        chips: chipsOf(byClaim.get(claim.id)),
      })),
    }));

  return {
    question: { id: questionId, title: index.title(questionId) ?? questionId },
    scaleSize: weights.length,
    columns,
    rows,
  };
}

/**
 * Turn one cell's weight positions per stance into chips, in the fixed stance order.
 *
 * @param stances - Weight positions per stance; undefined for an empty cell.
 * @returns The chips.
 */
function chipsOf(stances: Map<Stance, number[]> | undefined): MatrixChip[] {
  if (!stances) return [];
  return STANCES.flatMap((stance) => {
    const positions = stances.get(stance);
    if (!positions) return [];
    const [only] = positions;
    return positions.length === 1 && only !== undefined
      ? [{ stance, count: 1, weight: only }]
      : [{ stance, count: positions.length }];
  });
}

/**
 * Whether a source is an evaluation.
 *
 * @param source - The source.
 * @returns True for `source-type: evaluation`.
 */
function isEvaluation(source: Source): boolean {
  return source.sourceType === "evaluation";
}

/**
 * Row order: published sources before evaluations; within each group by year, missing years
 * last, then by citekey.
 *
 * @param a - First source.
 * @param b - Second source.
 * @returns Negative, zero or positive.
 */
function compareSources(a: Source, b: Source): number {
  const group = Number(isEvaluation(a)) - Number(isEvaluation(b));
  if (group !== 0) return group;
  const year = (a.year ?? Infinity) - (b.year ?? Infinity);
  if (year !== 0 && !Number.isNaN(year)) return year;
  return compare(a.citekey, b.citekey) || compare(a.id, b.id);
}
