/**
 * Types of the research model: questions, claims, sources with their findings and evidence
 * links, and argument notes (`docs/implementation-plan.md` §4, §4.5).
 *
 * @remarks
 * Host-neutral: a note is known by an opaque {@link NoteId} the host supplies, and link values
 * are kept exactly as written (for example `[[Title]]`) for the host to resolve.
 */

/** Opaque id the host gives a note: a file path in Obsidian, a page name or uuid elsewhere. */
export type NoteId = string;

/** The values of a claim's `assessment` property, in display order. */
export const ASSESSMENTS = ["unassessed", "accepted", "doubted", "rejected"] as const;
/** The user's own judgement of a claim. */
export type Assessment = (typeof ASSESSMENTS)[number];

/** The values of an evidence link's `stance` property, in display order. */
export const STANCES = ["supports", "contradicts", "qualifies", "related"] as const;
/** How an evidence link bears on its claim. */
export type Stance = (typeof STANCES)[number];

/** The values of an argument's `fan-verdict` property, in display order. */
export const FORM_VERDICTS = ["unreviewed", "needs-work", "sound-form"] as const;
/** The form verdict: the result of reviewing an argument against FAN's semantic rules. */
export type FormVerdict = (typeof FORM_VERDICTS)[number];

/** The default weight scale, weakest first; a weight counts as its 1-based position. */
export const DEFAULT_WEIGHTS: readonly string[] = ["weak", "moderate", "strong"];

/** Something wrong with a note's properties that the model worked around. */
export interface Problem {
  /** The note the problem is in. */
  note: NoteId;
  /** The property at fault, such as `evidence`. */
  property: string;
  /** A sentence describing the problem, for display. */
  message: string;
}

/** A research question note (`type: research-question`). */
export interface Question {
  /** Discriminant. */
  kind: "research-question";
  /** The note's id. */
  id: NoteId;
  /** The `status` property as written; undefined when missing. */
  status?: string;
}

/** A claim note (`type: claim`). */
export interface Claim {
  /** Discriminant. */
  kind: "claim";
  /** The note's id. */
  id: NoteId;
  /** Links to the research questions the claim serves, as written. */
  questions: string[];
  /** The user's assessment; `unassessed` when missing or unknown. */
  assessment: Assessment;
}

/** One proposition a source reports. */
export interface Finding {
  /** Global, opaque id of the form `f-<citekey>-<suffix>`. */
  id: string;
  /** The finding as one proposition. */
  text: string;
  /** Where in the source it is reported (page, table); undefined when missing. */
  locator?: string;
  /** The source note that reports it. */
  source: NoteId;
}

/** The relation between one finding and one claim. */
export interface EvidenceLink {
  /** The id of the finding, which belongs to the same source. */
  finding: string;
  /** Link to the claim, as written. */
  claim: string;
  /** How the finding bears on the claim. */
  stance: Stance;
  /** A value from the configured weight scale. */
  weight: string;
  /** A free-text note; undefined when missing. */
  note?: string;
  /** The source note that stores the link. */
  source: NoteId;
}

/** A source note (`type: source`), published work or evaluation. */
export interface Source {
  /** Discriminant. */
  kind: "source";
  /** The note's id. */
  id: NoteId;
  /** The citation key; the note's basename when the property is missing. */
  citekey: string;
  /** `source-type`, such as `paper` or `evaluation`; undefined when missing. */
  sourceType?: string;
  /** Author names; empty when missing. */
  authors: string[];
  /** Publication year; undefined when missing or not a whole number. */
  year?: number;
  /** DOI as written; undefined when missing. */
  doi?: string;
  /** The user's rating of the source's quality; undefined when missing. */
  quality?: string;
  /** For evaluations: how the result was obtained; undefined when missing. */
  method?: string;
  /** For evaluations: the result in brief; undefined when missing. */
  result?: string;
  /** For evaluations: the user's confidence in the result; undefined when missing. */
  confidence?: string;
  /** The well-formed findings, in written order. */
  findings: Finding[];
  /** The well-formed evidence links, in written order. */
  evidence: EvidenceLink[];
}

/**
 * Whether a source is an evaluation: the user's own experiment or replication.
 *
 * @param source - The source.
 * @returns True when its `source-type` is `evaluation`.
 */
export function isEvaluation(source: Source): boolean {
  return source.sourceType === "evaluation";
}

/** An argument note (`type: argument`): its link properties, not its FAN text. */
export interface ArgumentNote {
  /** Discriminant. */
  kind: "argument";
  /** The note's id. */
  id: NoteId;
  /** For a root argument: link to the claim it concludes; undefined otherwise. */
  claim?: string;
  /** For a child argument: link to its parent argument; undefined otherwise. */
  parent?: string;
  /** The parent's premise label this argument develops; undefined otherwise. */
  supports?: string;
  /** The parent's defeater label this argument counters; undefined otherwise. */
  addresses?: string;
  /** The form verdict; `unreviewed` when missing or unknown. */
  formVerdict: FormVerdict;
}

/** Any note the research model knows. */
export type ResearchNote = Question | Claim | Source | ArgumentNote;

/** The `type` values of research notes. */
export type NoteKind = ResearchNote["kind"];
