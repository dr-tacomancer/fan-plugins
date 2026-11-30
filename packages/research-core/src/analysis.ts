/**
 * Figures derived from a question's evidence: the evidence balance of a claim and the research
 * directions a question shows (`docs/implementation-plan.md` §5.2).
 *
 * @remarks
 * Pure functions over the index's lookups, so every host shows the same numbers. `ResearchIndex`
 * exposes them as `balance` and `directions`.
 */
import { compare } from "./compare";
import type { EvidenceEntry } from "./ResearchIndex";
import type { Claim, NoteId, Stance } from "./types";

/** The evidence balance of a claim: supporting and contradicting weight, side by side. */
export interface Balance {
  /** Sum of the `supports` links' weights, each counted as its 1-based position in the scale. */
  supporting: number;
  /** Sum of the `contradicts` links' weights, counted the same way. */
  contradicting: number;
  /** Number of evidence links per stance; `qualifies` and `related` only appear here. */
  counts: Record<Stance, number>;
}

/** Thresholds for research directions. */
export interface DirectionOptions {
  /** The current calendar year, used for stale evidence. */
  currentYear: number;
  /** A claim with fewer distinct sources than this is thin; default 3. */
  thinBelow?: number;
  /** Evidence older than this many years before `currentYear` is stale; default 3. */
  recencyYears?: number;
}

/** Default for {@link DirectionOptions.thinBelow}. */
export const DEFAULT_THIN_BELOW = 3;

/** Default for {@link DirectionOptions.recencyYears}. */
export const DEFAULT_RECENCY_YEARS = 3;

/**
 * A research direction: something about a claim's evidence or arguments worth following up.
 */
export type Direction =
  | {
      /** A defeater in one of the claim's argument trees that no counter-argument addresses. */
      kind: "open-defeater";
      /** The claim. */
      claim: NoteId;
      /** The argument note holding the defeater. */
      argument: NoteId;
      /** The defeater's label; undefined when it has none. */
      label?: string;
      /** The defeater's text; `{ref}` when it only refers to a label. */
      text: string;
      /** The label the defeater only refers to (a chunk like `{P1}`); undefined otherwise. */
      ref?: string;
    }
  | {
      /** A premise in one of the claim's argument trees with no sub-argument or finding. */
      kind: "bare-premise";
      /** The claim. */
      claim: NoteId;
      /** The argument note holding the premise. */
      argument: NoteId;
      /** The premise's label; undefined when it has none. */
      label?: string;
      /** The premise's text; `{ref}` when it only refers to a label. */
      text: string;
      /** The label the premise only refers to (a chunk like `{P1}`); undefined otherwise. */
      ref?: string;
    }
  | {
      /** Fewer than the threshold of distinct sources have a non-`related` link. */
      kind: "thin";
      /** The claim. */
      claim: NoteId;
      /** How many distinct sources do. */
      sources: number;
    }
  | {
      /** The newest linked source is older than the recency window. */
      kind: "stale";
      /** The claim. */
      claim: NoteId;
      /** The newest linked source's year. */
      newestYear: number;
    }
  | {
      /** An evaluation and published sources link to the claim with opposite stances. */
      kind: "evaluation-disagreement";
      /** The claim. */
      claim: NoteId;
      /** The evaluation source. */
      evaluation: NoteId;
      /** Number of distinct published findings whose stance opposes the evaluation's. */
      opposing: number;
    }
  | {
      /**
       * A finding contradicts the claim, but its label is never a defeater in the claim's root
       * arguments' trees, nor cited in a counter-argument.
       */
      kind: "unaddressed-contradiction";
      /** The claim. */
      claim: NoteId;
      /** The finding's id. */
      finding: string;
      /** The source that reports it. */
      source: NoteId;
      /** The claim's root arguments, which "add as defeater" can target. */
      roots: NoteId[];
    }
  | {
      /** The claim's assessment goes against its evidence balance. */
      kind: "assessment-mismatch";
      /** The claim. */
      claim: NoteId;
      /** The assessment that disagrees. */
      assessment: "accepted" | "rejected";
      /** The claim's supporting weight. */
      supporting: number;
      /** The claim's contradicting weight. */
      contradicting: number;
    };

/** The order directions are listed in, by kind. */
const KIND_ORDER: Direction["kind"][] = [
  "open-defeater",
  "bare-premise",
  "thin",
  "stale",
  "evaluation-disagreement",
  "unaddressed-contradiction",
  "assessment-mismatch",
];

/**
 * Compute the evidence balance of a set of evidence links.
 *
 * @param entries - The claim's evidence entries.
 * @param weights - The weight scale, weakest first; a weight counts as its position plus one.
 * @returns The balance.
 */
export function balanceOf(entries: readonly EvidenceEntry[], weights: readonly string[]): Balance {
  const balance: Balance = {
    supporting: 0,
    contradicting: 0,
    counts: { supports: 0, contradicts: 0, qualifies: 0, related: 0 },
  };
  for (const { link } of entries) {
    balance.counts[link.stance] += 1;
    // The index parses notes and computes balances with the same scale, and parseNote drops
    // links with a weight outside it, so this is never 0.
    const value = weights.indexOf(link.weight) + 1;
    if (link.stance === "supports") balance.supporting += value;
    if (link.stance === "contradicts") balance.contradicting += value;
  }
  return balance;
}

/**
 * Compute the research directions for a set of claims.
 *
 * @param claims - The question's claims.
 * @param evidenceFor - The evidence entries of a claim.
 * @param weights - The weight scale, for the balance behind assessment mismatches.
 * @param options - Thresholds and the current year.
 * @param fromArguments - The argument-based directions of a claim (open defeaters, bare
 *   premises, unaddressed contradictions), in the order to show them; defaults to none.
 * @returns The directions, ordered by kind, then claim id, then evaluation id; directions that
 *   tie keep the order they were made in.
 */
export function directionsFor(
  claims: readonly Claim[],
  evidenceFor: (claim: NoteId) => readonly EvidenceEntry[],
  weights: readonly string[],
  options: DirectionOptions,
  fromArguments: (claim: NoteId) => Direction[] = () => [],
): Direction[] {
  const thinBelow = options.thinBelow ?? DEFAULT_THIN_BELOW;
  const recency = options.recencyYears ?? DEFAULT_RECENCY_YEARS;
  const out: Direction[] = [];
  for (const claim of claims) {
    const entries = evidenceFor(claim.id);
    out.push(...fromArguments(claim.id));

    const counted = new Set(
      entries.filter((e) => e.link.stance !== "related").map((e) => e.source.id),
    );
    if (counted.size < thinBelow)
      out.push({ kind: "thin", claim: claim.id, sources: counted.size });

    const years = entries.flatMap((e) => (e.source.year === undefined ? [] : [e.source.year]));
    if (years.length > 0) {
      const newestYear = Math.max(...years);
      if (options.currentYear - newestYear > recency) {
        out.push({ kind: "stale", claim: claim.id, newestYear });
      }
    }

    out.push(...disagreements(claim.id, entries));

    const { supporting, contradicting } = balanceOf(entries, weights);
    if (
      (claim.assessment === "accepted" && contradicting > supporting) ||
      (claim.assessment === "rejected" && supporting > contradicting)
    ) {
      out.push({
        kind: "assessment-mismatch",
        claim: claim.id,
        assessment: claim.assessment,
        supporting,
        contradicting,
      });
    }
  }
  return out.sort(
    (a, b) =>
      KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) ||
      compare(a.claim, b.claim) ||
      compare(evaluationOf(a), evaluationOf(b)),
  );
}

/**
 * Find the evaluations that disagree with published sources on one claim.
 *
 * @param claim - The claim.
 * @param entries - Its evidence entries.
 * @returns One direction per disagreeing evaluation.
 */
function disagreements(claim: NoteId, entries: readonly EvidenceEntry[]): Direction[] {
  const isEvaluation = (e: EvidenceEntry): boolean => e.source.sourceType === "evaluation";
  const opposite: Partial<Record<Stance, Stance>> = {
    supports: "contradicts",
    contradicts: "supports",
  };
  const byEvaluation = new Map<NoteId, Set<Stance>>();
  for (const e of entries) {
    if (!isEvaluation(e) || !opposite[e.link.stance]) continue;
    const stances = byEvaluation.get(e.source.id) ?? new Set<Stance>();
    stances.add(e.link.stance);
    byEvaluation.set(e.source.id, stances);
  }
  const out: Direction[] = [];
  for (const [evaluation, stances] of byEvaluation) {
    const against = new Set([...stances].map((s) => opposite[s]));
    const opposing = new Set(
      entries
        .filter((e) => !isEvaluation(e) && against.has(e.link.stance))
        .map((e) => e.finding.id),
    );
    if (opposing.size > 0) {
      out.push({ kind: "evaluation-disagreement", claim, evaluation, opposing: opposing.size });
    }
  }
  return out;
}

/**
 * The evaluation a direction names, for sorting.
 *
 * @param d - The direction.
 * @returns The evaluation id, or an empty string.
 */
function evaluationOf(d: Direction): string {
  return d.kind === "evaluation-disagreement" ? d.evaluation : "";
}
