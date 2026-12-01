/**
 * Host-neutral display model for the evidence matrix's timeline (`docs/implementation-plan.md`
 * §5.2, mockup 4): how the evidence on one claim developed over time.
 *
 * @remarks
 * Each evidence link to the claim becomes a dot at its source's year. The axis runs to the
 * current year, which the host passes in, so a run of empty recent years shows the evidence is
 * stale. The caption is factual only (link count, year range, first contradicting year); the
 * model never interprets the evidence.
 */
import { compareSources, type MatrixCellRef } from "./matrix";
import type { ResearchIndex } from "./ResearchIndex";
import { isEvaluation, type NoteId, type Stance } from "./types";

/** Options for {@link timelineModel}. */
export interface TimelineOptions {
  /** The current year, the axis's last year unless a source is dated later. */
  currentYear: number;
}

/** One evidence link on the timeline. */
export interface TimelineDot {
  /** The link's stance, which colours the dot. */
  stance: Stance;
  /** True when the source is an evaluation; such dots are drawn dashed. */
  evaluation: boolean;
  /** The link's source. */
  source: {
    /** Its note. */
    id: NoteId;
    /** Its citekey. */
    citekey: string;
  };
  /** The finding the link cites. */
  finding: {
    /** Its id. */
    id: string;
    /** Its text. */
    text: string;
  };
  /** The hover text: the citekey and the finding, e.g. "lee2025: Long inputs lose recall". */
  label: string;
  /** The matrix cell a click on the dot selects. */
  cell: MatrixCellRef;
}

/** One year of the axis. */
export interface TimelineYear {
  /** The year. */
  year: number;
  /**
   * Its dots: published sources before evaluations, then by citekey, each source's links in
   * written order (the matrix's row order). Empty for a year without evidence.
   */
  dots: TimelineDot[];
}

/** The timeline's factual caption. */
export interface TimelineCaption {
  /** How many evidence links are drawn (links from sources without a year aren't). */
  links: number;
  /** The earliest drawn link's year; undefined when no link is drawn. */
  from?: number;
  /** The latest drawn link's year; undefined when no link is drawn. */
  to?: number;
  /** The year of the earliest drawn `contradicts` link; undefined when there is none. */
  firstContradicting?: number;
  /**
   * The caption as shown, e.g. "4 links · 2019–2025 · first contradicting link 2024", or
   * "No dated evidence links yet." when no link is drawn.
   */
  text: string;
}

/** Everything the timeline shows for one claim. */
export interface TimelineModel {
  /** The claim. */
  claim: {
    /** Its note. */
    id: NoteId;
    /** Its title. */
    title: string;
  };
  /**
   * Every year from the earliest drawn link's year to the current year (or to the latest
   * source's year, when that is later); empty when no link is drawn.
   */
  years: TimelineYear[];
  /** How many sources with evidence links to the claim have no year, and so aren't drawn. */
  undatedSources: number;
  /**
   * Says how many linked sources are left off, e.g. "1 linked source has no year and is left
   * off."; undefined when every linked source has a year.
   */
  undatedNote?: string;
  /** The caption. */
  caption: TimelineCaption;
}

/**
 * Build the timeline of one claim's evidence links.
 *
 * @param index - The research index.
 * @param claimId - The claim note.
 * @param options - The current year.
 * @returns The model, or undefined when the note isn't a claim.
 *
 * @example
 * ```ts
 * const timeline = timelineModel(index, "Claims/A.md", { currentYear: new Date().getFullYear() });
 * ```
 */
export function timelineModel(
  index: ResearchIndex,
  claimId: NoteId,
  options: TimelineOptions,
): TimelineModel | undefined {
  if (index.note(claimId)?.kind !== "claim") return undefined;

  const undated = new Set<NoteId>();
  const byYear = new Map<number, TimelineDot[]>();
  // A stable sort keeps each source's links in written order.
  const entries = [...index.evidenceFor(claimId)].sort((a, b) =>
    compareSources(a.source, b.source),
  );
  for (const { link, source, finding } of entries) {
    if (source.year === undefined) {
      undated.add(source.id);
      continue;
    }
    const dots = byYear.get(source.year) ?? [];
    dots.push({
      stance: link.stance,
      evaluation: isEvaluation(source),
      source: { id: source.id, citekey: source.citekey },
      finding: { id: finding.id, text: finding.text },
      label: `${source.citekey}: ${finding.text}`,
      cell: { source: source.id, claim: claimId },
    });
    byYear.set(source.year, dots);
  }

  const linked = [...byYear.keys()];
  const years: TimelineYear[] = [];
  if (linked.length > 0) {
    const first = Math.min(...linked);
    const last = Math.max(options.currentYear, ...linked);
    for (let year = first; year <= last; year++) years.push({ year, dots: byYear.get(year) ?? [] });
  }

  const model: TimelineModel = {
    claim: { id: claimId, title: index.title(claimId) ?? claimId },
    years,
    undatedSources: undated.size,
    caption: captionOf(years),
  };
  if (undated.size > 0) {
    model.undatedNote =
      undated.size === 1
        ? "1 linked source has no year and is left off."
        : `${undated.size} linked sources have no year and are left off.`;
  }
  return model;
}

/**
 * The factual caption of the drawn links.
 *
 * @param years - The axis, oldest first.
 * @returns The caption's figures and text.
 */
function captionOf(years: TimelineYear[]): TimelineCaption {
  const withDots = years.filter((y) => y.dots.length > 0);
  const links = withDots.reduce((sum, y) => sum + y.dots.length, 0);
  const from = withDots[0]?.year;
  const to = withDots.at(-1)?.year;
  if (links === 0 || from === undefined || to === undefined) {
    return { links: 0, text: "No dated evidence links yet." };
  }
  const firstContradicting = withDots.find((y) =>
    y.dots.some((d) => d.stance === "contradicts"),
  )?.year;
  const parts = [
    links === 1 ? "1 link" : `${links} links`,
    from === to ? `${from}` : `${from}–${to}`,
  ];
  if (firstContradicting !== undefined)
    parts.push(`first contradicting link ${firstContradicting}`);
  const caption: TimelineCaption = { links, from, to, text: parts.join(" · ") };
  if (firstContradicting !== undefined) caption.firstContradicting = firstContradicting;
  return caption;
}
