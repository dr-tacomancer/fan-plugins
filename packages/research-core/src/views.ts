/**
 * Host-neutral display models for the research dashboard and the tracker panel
 * (`docs/implementation-plan.md` §5.2, mockup 1).
 *
 * @remarks
 * These turn the index's figures into the rows, wording and actions a view shows, so every host
 * says the same thing. Actions are intents ({@link ViewAction}); the host carries them out
 * (opening a note, prompting for a new question). Nothing here knows a host's link syntax.
 */
import type { Direction, DirectionOptions } from "./analysis";
import { withoutTermMarks } from "./arguments";
import type { ResearchIndex } from "./ResearchIndex";
import type { Strength } from "fan-core";
import type { Assessment, FormVerdict, NoteId, Stance } from "./types";

/** What a view says until the host has loaded the research index. */
export const LOADING_MESSAGE = "Loading research notes…";

/** Something a view's button asks the host to do. */
export type ViewAction =
  | {
      /** Open a note. */
      kind: "open-note";
      /** The note. */
      note: NoteId;
    }
  | {
      /** Create a research question from a claim (the host prompts for its name). */
      kind: "promote-to-question";
      /** The claim it starts from. */
      claim: NoteId;
    }
  | {
      /**
       * Create a claim from a premise's or defeater's text (the host prompts for its name). The
       * new claim serves the same research questions as the claim the argument concludes.
       */
      kind: "promote-to-claim";
      /** The text it starts from, without FAN term marks. */
      text: string;
      /** The claim whose questions the new claim serves. */
      claim: NoteId;
    }
  | {
      /** Create a child argument that develops a premise (the host prompts for its name). */
      kind: "develop-premise";
      /** The argument note holding the premise. */
      argument: NoteId;
      /** The premise's label. */
      label: string;
    }
  | {
      /** Create a counter-argument that addresses a defeater (the host prompts for its name). */
      kind: "counter-defeater";
      /** The argument note holding the defeater. */
      argument: NoteId;
      /** The defeater's label. */
      label: string;
    }
  | {
      /** Open the evidence matrix of a research question. */
      kind: "open-evidence-matrix";
      /** The question note. */
      question: NoteId;
    }
  | {
      /** Open the argument tree of the compound argument an argument note belongs to. */
      kind: "open-argument-tree";
      /** The argument note. */
      argument: NoteId;
    }
  | {
      /** Add a finding to an argument as a defeater, labelled with the finding's id. */
      kind: "add-defeater";
      /** The argument note to add it to. */
      argument: NoteId;
      /** The finding's id. */
      finding: string;
    }
  | ({
      /**
       * Change an evidence link's stance, weight or note (the host asks for the new values).
       * Its finding and claim stay as they are.
       */
      kind: "edit-evidence-link";
    } & EvidenceLinkRef)
  | ({
      /** Remove one evidence link, keeping its finding (the host asks for confirmation). */
      kind: "remove-evidence-link";
    } & EvidenceLinkRef)
  | {
      /**
       * Add an evidence link from a source to a claim (the host asks for the finding, stance,
       * weight and note, with the claim already chosen).
       */
      kind: "link-evidence";
      /** The source note to write the link to. */
      source: NoteId;
      /** The claim note the link will point to. */
      claim: NoteId;
    };

/** An evidence link as the views name it: its source, finding and claim. */
export interface EvidenceLinkRef {
  /** The source note that stores the link. */
  source: NoteId;
  /** The id of the finding the link cites. */
  finding: string;
  /** The claim note the link points to. */
  claim: NoteId;
}

/** A labelled action button. */
export interface ActionButton {
  /** The button's text. */
  label: string;
  /** What it does. */
  action: ViewAction;
}

/** One summary card in the dashboard header. */
export interface SummaryCard {
  /** What is counted, e.g. "Claims". */
  label: string;
  /** The count. */
  value: number;
  /** A short breakdown, or an empty string. */
  detail: string;
}

/** One root argument listed under its claim. */
export interface ArgumentRow {
  /** The argument note. */
  id: NoteId;
  /** Its title. */
  title: string;
  /** Its form verdict. */
  verdict: FormVerdict;
  /** Its reasoning strength; undefined when it has no parsed reasoning. */
  strength?: Strength;
  /** Bare premises in its whole tree; undefined when it has no parsed FAN. */
  barePremises?: number;
  /** Open defeaters in its whole tree; undefined when it has no parsed FAN. */
  openDefeaters?: number;
  /** The summary shown, e.g. "justified · 2 bare premises · 1 open defeater". */
  detail: string;
}

/** One claim row of the dashboard. */
export interface ClaimRow {
  /** The claim note. */
  id: NoteId;
  /** Its title. */
  title: string;
  /** Supporting weight. */
  supporting: number;
  /** Contradicting weight. */
  contradicting: number;
  /** The user's assessment. */
  assessment: Assessment;
  /**
   * Distinct findings and sources linked, then any `qualifies` and `related` link counts, e.g.
   * "4 findings · 3 sources · 1 qualifies".
   */
  detail: string;
  /** The claim's root arguments. */
  arguments: ArgumentRow[];
}

/** One research direction, worded. */
export interface DirectionRow {
  /** The direction's kind. */
  kind: Direction["kind"];
  /** A short tag shown as a chip. */
  tag: string;
  /** The sentence shown. */
  text: string;
  /** The actions offered. */
  actions: ActionButton[];
}

/** Everything the research dashboard shows for one question. */
export interface DashboardModel {
  /** The question. */
  question: {
    /** Its note. */
    id: NoteId;
    /** Its title. */
    title: string;
    /** Its `status`, when set. */
    status?: string;
  };
  /** One line of counts, e.g. "3 sources · 4 findings · 1 evaluation". */
  stats: string;
  /** Summary cards: claims, findings, arguments, directions. */
  cards: SummaryCard[];
  /** The question's claims, ordered by id. */
  claims: ClaimRow[];
  /** The research directions. */
  directions: DirectionRow[];
}

/** One question row of the tracker panel. */
export interface QuestionRow {
  /** The question note. */
  id: NoteId;
  /** Its title. */
  title: string;
  /** Status and counts, e.g. "active · 2 claims · 1 argument". */
  detail: string;
}

/** One recently linked finding in the tracker panel. */
export interface RecentRow {
  /** The finding's text. */
  finding: string;
  /** The source's citekey, with the finding's locator when it has one. */
  source: string;
  /** The title of the claim it is linked to. */
  claim: string;
  /** The link's stance. */
  stance: Stance;
  /** Opens the source note. */
  open: ViewAction;
}

/** Everything the tracker panel shows. */
export interface TrackerModel {
  /** Every research question, ordered by id. */
  questions: QuestionRow[];
  /** The most recently linked findings, newest first. */
  recent: RecentRow[];
  /** Arguments with neither `claim` nor `parent`. */
  unattached: {
    /** The argument note. */
    id: NoteId;
    /** Its title. */
    title: string;
  }[];
}

/** Options for {@link trackerModel}. */
export interface TrackerOptions {
  /** How many recently linked findings to show; default 5. */
  recent?: number;
}

/**
 * Build the research dashboard for a question.
 *
 * @param index - The research index.
 * @param questionId - The question note.
 * @param options - Thresholds and the current year for research directions.
 * @returns The model, or undefined when the note isn't a research question.
 *
 * @example
 * ```ts
 * const model = dashboardModel(index, "Research Questions/Q.md", { currentYear: 2026 });
 * ```
 */
export function dashboardModel(
  index: ResearchIndex,
  questionId: NoteId,
  options: DirectionOptions,
): DashboardModel | undefined {
  const question = index.note(questionId);
  if (question?.kind !== "research-question") return undefined;
  const title = titleOf(index);
  const summary = index.questionSummary(questionId);
  const directions = index.directions(questionId, options);

  const claims: ClaimRow[] = index.claimsOf(questionId).map((claim) => {
    const balance = index.balance(claim.id);
    const entries = index.evidenceFor(claim.id);
    return {
      id: claim.id,
      title: title(claim.id),
      supporting: balance.supporting,
      contradicting: balance.contradicting,
      assessment: claim.assessment,
      detail: [
        count(new Set(entries.map((e) => e.finding.id)).size, "finding"),
        count(new Set(entries.map((e) => e.source.id)).size, "source"),
        balance.counts.qualifies ? `${balance.counts.qualifies} qualifies` : "",
        balance.counts.related ? `${balance.counts.related} related` : "",
      ]
        .filter(Boolean)
        .join(" · "),
      arguments: index
        .rootArgumentsOf(claim.id)
        .map((a) => argumentRow(index, a.id, a.formVerdict)),
    };
  });

  const ofKind = (kind: Direction["kind"]): number =>
    directions.filter((d) => d.kind === kind).length;
  const unreviewed = claims
    .flatMap((c) => c.arguments)
    .filter((a) => a.verdict === "unreviewed").length;

  return {
    question: {
      id: questionId,
      title: title(questionId),
      ...(question.status === undefined ? {} : { status: question.status }),
    },
    stats: [
      count(summary.sources, "source"),
      count(summary.findings, "finding"),
      count(summary.evaluations, "evaluation"),
    ].join(" · "),
    cards: [
      {
        label: "Claims",
        value: summary.claims,
        detail: [
          ofKind("thin") ? `${ofKind("thin")} thin` : "",
          ofKind("stale") ? `${ofKind("stale")} stale` : "",
        ]
          .filter(Boolean)
          .join(" · "),
      },
      {
        label: "Findings",
        value: summary.findings,
        detail: `${summary.supportingFindings} support · ${summary.contradictingFindings} contradict`,
      },
      {
        label: "Arguments",
        value: summary.arguments,
        detail: unreviewed ? `${unreviewed} unreviewed` : "",
      },
      { label: "Directions", value: directions.length, detail: "" },
    ],
    claims,
    directions: directions.map((d) => directionRow(d, title, index)),
  };
}

/**
 * Build the tracker panel: questions, recently linked findings and unattached arguments.
 *
 * @param index - The research index.
 * @param options - How many recent links to show.
 * @returns The model.
 */
export function trackerModel(index: ResearchIndex, options: TrackerOptions = {}): TrackerModel {
  const title = titleOf(index);
  return {
    questions: index.questions().map((q) => {
      const summary = index.questionSummary(q.id);
      return {
        id: q.id,
        title: title(q.id),
        detail: [
          q.status ?? "no status",
          count(summary.claims, "claim"),
          count(summary.arguments, "argument"),
        ].join(" · "),
      };
    }),
    recent: index.recentLinks(options.recent ?? 5).map(({ entry, claim }) => ({
      finding: entry.finding.text,
      source:
        entry.finding.locator === undefined
          ? entry.source.citekey
          : `${entry.source.citekey} · ${entry.finding.locator}`,
      claim: title(claim),
      stance: entry.link.stance,
      open: { kind: "open-note", note: entry.source.id },
    })),
    unattached: index.unattachedArguments().map((a) => ({ id: a.id, title: title(a.id) })),
  };
}

/**
 * Word a research direction and pick its actions.
 *
 * @param d - The direction.
 * @param title - Looks up a note's title.
 * @param index - The research index, for the claim's evidence and a finding's text. A thin
 *   claim with no evidence links "has no evidence yet", one with only `related` links "rests on
 *   0 sources".
 * @returns The row.
 */
function directionRow(
  d: Direction,
  title: (id: NoteId) => string,
  index: ResearchIndex,
): DirectionRow {
  const claim = `“${title(d.claim)}”`;
  const links = index.evidenceFor(d.claim).length;
  const openClaim: ActionButton = {
    label: "Open claim",
    action: { kind: "open-note", note: d.claim },
  };
  const promote: ActionButton = {
    label: "Promote to question",
    action: { kind: "promote-to-question", claim: d.claim },
  };
  switch (d.kind) {
    case "open-defeater":
    case "bare-premise": {
      const defeater = d.kind === "open-defeater";
      const label = d.label === undefined ? "" : ` {${d.label}}`;
      const actions: ActionButton[] = [];
      if (d.label !== undefined) {
        actions.push(
          defeater
            ? {
                label: "Counter defeater",
                action: { kind: "counter-defeater", argument: d.argument, label: d.label },
              }
            : {
                label: "Develop premise",
                action: { kind: "develop-premise", argument: d.argument, label: d.label },
              },
        );
      }
      // A chunk that only refers to a label has no text of its own to make a claim from.
      if (d.ref === undefined) {
        actions.push({
          label: "Promote to claim",
          action: { kind: "promote-to-claim", text: withoutTermMarks(d.text), claim: d.claim },
        });
      }
      actions.push({ label: "Open argument", action: { kind: "open-note", note: d.argument } });
      return {
        kind: d.kind,
        tag: defeater ? "defeater" : "bare premise",
        text: `${defeater ? "Open defeater" : "Bare premise"}${label} in “${title(d.argument)}”: ${d.text}`,
        actions,
      };
    }
    case "unaddressed-contradiction": {
      const entry = index.finding(d.finding);
      const what = entry ? `“${entry.finding.text}” (${entry.source.citekey})` : d.finding;
      return {
        kind: d.kind,
        tag: "contradiction",
        text: `${what} contradicts ${claim}, but no argument addresses it`,
        actions: [
          ...d.roots.map((root): ActionButton => ({
            label: `Add as defeater to “${title(root)}”`,
            action: { kind: "add-defeater", argument: root, finding: d.finding },
          })),
          { label: "Open source", action: { kind: "open-note", note: d.source } },
        ],
      };
    }
    case "thin":
      return {
        kind: d.kind,
        tag: "thin",
        text:
          links === 0
            ? `${claim} has no evidence yet`
            : `${claim} rests on ${count(d.sources, "source")}`,
        actions: [openClaim, promote],
      };
    case "stale":
      return {
        kind: d.kind,
        tag: "stale",
        text: `${claim}: newest evidence is from ${d.newestYear}`,
        actions: [openClaim, promote],
      };
    case "evaluation-disagreement":
      return {
        kind: d.kind,
        tag: "evaluation",
        text: `${title(d.evaluation)} disagrees with ${count(d.opposing, "published finding")} on ${claim}`,
        actions: [
          { label: "Open evaluation", action: { kind: "open-note", note: d.evaluation } },
          openClaim,
        ],
      };
    case "assessment-mismatch": {
      const leans = d.assessment === "accepted" ? "against" : "towards";
      return {
        kind: d.kind,
        tag: "assessment",
        text: `${claim} is ${d.assessment}, but its evidence leans ${leans} it (${d.supporting} · ${d.contradicting})`,
        actions: [openClaim],
      };
    }
  }
}

/**
 * Summarise a root argument and its tree for the dashboard.
 *
 * @param index - The research index.
 * @param id - The root argument note.
 * @param verdict - Its form verdict.
 * @returns The row; without counts when the note has no parsed argument.
 */
function argumentRow(index: ResearchIndex, id: NoteId, verdict: FormVerdict): ArgumentRow {
  const row: ArgumentRow = { id, title: index.title(id) ?? id, verdict, detail: "no FAN yet" };
  const tree = index.argumentTree(id);
  if (!tree) return row;
  const { totals, summary } = tree.root;
  row.barePremises = totals.barePremises;
  row.openDefeaters = totals.openDefeaters;
  if (summary.strength !== undefined) row.strength = summary.strength;
  row.detail = [
    summary.strength ?? "",
    count(totals.barePremises, "bare premise"),
    count(totals.openDefeaters, "open defeater"),
  ]
    .filter(Boolean)
    .join(" · ");
  return row;
}

/**
 * A title lookup that falls back to the id for a note the index doesn't hold.
 *
 * @param index - The research index.
 * @returns A function from note id to title.
 */
function titleOf(index: ResearchIndex): (id: NoteId) => string {
  return (id) => index.title(id) ?? id;
}

/**
 * A count with its noun, pluralised with "s".
 *
 * @param n - The count.
 * @param noun - The singular noun.
 * @returns For example "1 source" or "3 sources".
 */
function count(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? "" : "s"}`;
}
