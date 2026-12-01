/**
 * The in-memory research index: questions ↔ claims ↔ evidence ↔ arguments, built from note
 * properties and argument notes' FAN text (`docs/implementation-plan.md` §4.5, §5.1).
 *
 * @remarks
 * The host feeds it notes (`load` once, then `upsert`, `remove`, `rename`) and supplies link
 * resolution and a timer. Changes are queued and applied together after a quiet period, then the
 * index emits `index-updated` and one `question-updated:<id>` per question whose view changed.
 *
 * Each change re-parses only the notes it concerns. The lookups are then derived again from
 * the parsed notes, because a new or renamed note can make other notes' links resolve
 * differently. Deriving reads no files and is cheap next to parsing.
 */
import { labelKey, parse, type Argument, type FanDocument } from "fan-core";
import {
  balanceOf,
  directionsFor,
  type Balance,
  type Direction,
  type DirectionOptions,
} from "./analysis";
import {
  argumentDirections,
  argumentTree,
  checkArgument,
  premiseHints,
  rootOf,
  scopeOf,
  type ArgumentLookup,
  type ArgumentTree,
  type ResearchDiagnostic,
  type Scope,
} from "./arguments";
import { compare } from "./compare";
import { parseNote } from "./parseNote";
import type {
  ArgumentNote,
  Claim,
  EvidenceLink,
  Finding,
  NoteId,
  NoteKind,
  Problem,
  Question,
  ResearchNote,
  Source,
  Stance,
} from "./types";
import { DEFAULT_WEIGHTS, isEvaluation } from "./types";

/** One note as the host hands it over: id, name and properties, never the body. */
export interface NoteInput {
  /** The note's opaque id. */
  id: NoteId;
  /** The note's name without folder or extension. */
  basename: string;
  /** The note's properties as the host parsed them (any shape); undefined when it has none. */
  properties: unknown;
  /** When the note last changed, in ms since the epoch; used to order recently linked findings. */
  modified?: number;
  /**
   * The text of the note's first `fan` block, without its fence; undefined when it has none.
   * Kept only for argument notes, which hold one argument (ADR-0001).
   */
  fan?: string;
}

/** A host-supplied timer, so the index runs on any host's scheduler. */
export interface Timer {
  /** Run a callback after a delay in milliseconds; returns a handle for `clear`. */
  set(fn: () => void, ms: number): unknown;
  /** Cancel a pending callback by its handle. */
  clear(handle: unknown): void;
}

/** Options for {@link ResearchIndex}. */
export interface ResearchIndexOptions {
  /** Which note a link value points to, as seen from a note; null when it resolves nowhere. */
  resolve(link: string, from: NoteId): NoteId | null;
  /**
   * The weight scale, weakest first; defaults to `DEFAULT_WEIGHTS`. Read at each `load`, so a
   * changed scale takes effect when the host reloads the index.
   */
  weights?: readonly string[];
  /** Quiet period before queued changes apply, in milliseconds; defaults to 300. */
  debounceMs?: number;
  /** The timer; defaults to `setTimeout`/`clearTimeout`. */
  timer?: Timer;
}

/** An evidence link with the finding and source it comes from. */
export interface EvidenceEntry {
  /** The link. */
  link: EvidenceLink;
  /** The finding it cites. */
  finding: Finding;
  /** The source that stores both. */
  source: Source;
}

/** A finding with its source. */
export interface FindingEntry {
  /** The finding. */
  finding: Finding;
  /** The source that reports it. */
  source: Source;
}

/** An argument chunk labelled with a finding id: where an argument cites the finding. */
export interface CitingArgument {
  /** The argument note. */
  argument: NoteId;
  /** Whether the labelled chunk is one of the argument's premises or one of its defeaters. */
  role: "premise" | "defeater";
  /**
   * The label of the argument's conclusion, as written (for a child argument, the parent's
   * premise label it refers to, such as `P1`); undefined when the conclusion has none.
   */
  conclusion?: string;
}

/** Counts that summarise a question, for a dashboard header. */
export interface QuestionSummary {
  /** Claims serving the question. */
  claims: number;
  /** Distinct sources with an evidence link to one of those claims. */
  sources: number;
  /** Distinct findings linked to those claims. */
  findings: number;
  /** How many of those sources are evaluations. */
  evaluations: number;
  /** Distinct findings with a `supports` link to one of the claims. */
  supportingFindings: number;
  /** Distinct findings with a `contradicts` link to one of the claims. */
  contradictingFindings: number;
  /** Root arguments of those claims. */
  arguments: number;
}

/** An evidence link with the claim it resolved to, for a "recently linked" list. */
export interface RecentLink {
  /** The link, its finding and its source. */
  entry: EvidenceEntry;
  /** The claim the link points to. */
  claim: NoteId;
}

/** Events the index emits: `index-updated`, or `question-updated:<question id>`. */
export type ResearchIndexEvent = "index-updated" | `question-updated:${string}`;

/** A recent link with the keys it is sorted by. */
interface Ranked {
  /** The link. */
  link: RecentLink;
  /** Its source's modification time; -Infinity when unknown. */
  modified: number;
  /** Its position in the source's evidence list. */
  position: number;
}

/** A parsed note with the problems found while parsing it. */
interface Entry {
  /** The note. */
  note: ResearchNote;
  /** Its parse problems. */
  problems: Problem[];
  /** The note's name, shown as its title. */
  basename: string;
  /** When it last changed, in ms since the epoch, if the host said. */
  modified?: number;
  /** For an argument note: its FAN, parsed without outside context. */
  fan?: FanDocument;
}

/** Everything derived from the parsed notes. */
interface Derived {
  /** Claims by the question they serve. */
  claimsByQuestion: Map<NoteId, Claim[]>;
  /** Evidence entries by claim. */
  evidenceByClaim: Map<NoteId, EvidenceEntry[]>;
  /** Root arguments by claim. */
  rootsByClaim: Map<NoteId, ArgumentNote[]>;
  /** The claim each root argument resolves to, by argument. */
  claimByArgument: Map<NoteId, NoteId>;
  /** The parent each child argument resolves to, by child. */
  parentByArgument: Map<NoteId, NoteId>;
  /** Child arguments by parent, ordered by id. */
  childrenByArgument: Map<NoteId, ArgumentNote[]>;
  /** The note each parsed argument comes from. */
  noteByArgument: Map<Argument, NoteId>;
  /** Findings by id. */
  findings: Map<string, FindingEntry>;
  /** Where arguments cite each finding, by the finding label's `labelKey`. */
  citingByLabel: Map<string, CitingArgument[]>;
  /** Problems found while resolving links. */
  problems: Problem[];
}

/**
 * Resolve a link of a note to a note of the expected kind, recording a problem (on the given
 * property) and returning undefined when it doesn't resolve to one.
 */
type ResolveTarget = (
  link: string,
  from: ResearchNote,
  property: string,
  kind: NoteKind,
) => NoteId | undefined;

/** The default timer, on the global `setTimeout`. */
const GLOBAL_TIMER: Timer = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/**
 * The research index of one vault (or graph, in another host).
 *
 * @example
 * ```ts
 * const index = new ResearchIndex({ resolve: (link, from) => host.resolve(link, from) });
 * index.load(host.allNotes());
 * index.on("index-updated", () => view.refresh());
 * index.claimsOf("Research Questions/Q-03.md");
 * ```
 */
export class ResearchIndex implements ArgumentLookup {
  /** Parsed notes by id, with their parse problems. Only research notes are kept. */
  private readonly notes = new Map<NoteId, Entry>();
  /** Queued changes: a note to (re)parse, or null to remove it. */
  private readonly pending = new Map<NoteId, NoteInput | null>();
  /** Listeners by event name. */
  private readonly listeners = new Map<string, Set<() => void>>();
  /** The pending flush, if any. */
  private timerHandle: unknown = undefined;
  /** Whether a flush is scheduled. */
  private scheduled = false;
  /** The derived lookups. */
  private derived: Derived = emptyDerived();
  /** The weight scale the held notes were parsed with; balances use the same one. */
  private scale: readonly string[];
  /** Whether `load` has run. */
  private loaded = false;

  /**
   * Create an empty index.
   *
   * @param options - Link resolution, weight scale, debounce delay and timer.
   */
  constructor(private readonly options: ResearchIndexOptions) {
    this.scale = options.weights ?? DEFAULT_WEIGHTS;
  }

  /**
   * Replace the whole index with these notes, at once (no debounce), and emit `index-updated`.
   *
   * @param notes - Every note of the vault; notes that aren't research notes are skipped.
   */
  load(notes: Iterable<NoteInput>): void {
    this.cancel();
    this.pending.clear();
    this.notes.clear();
    this.scale = this.options.weights ?? DEFAULT_WEIGHTS;
    for (const input of notes) this.parseInto(input);
    this.derived = this.derive();
    this.loaded = true;
    this.emit("index-updated");
  }

  /**
   * Queue a new or changed note.
   *
   * @param note - The note as it is now.
   */
  upsert(note: NoteInput): void {
    this.pending.set(note.id, note);
    this.schedule();
  }

  /**
   * Queue a deleted note.
   *
   * @param id - The note's id.
   */
  remove(id: NoteId): void {
    this.pending.set(id, null);
    this.schedule();
  }

  /**
   * Queue a renamed or moved note. It is parsed again, since a source's citekey can come from
   * its name.
   *
   * @param from - The note's old id.
   * @param note - The note under its new id.
   */
  rename(from: NoteId, note: NoteInput): void {
    this.pending.set(from, null);
    this.pending.set(note.id, note);
    this.schedule();
  }

  /**
   * Apply queued changes now and emit events. Does nothing when nothing is queued.
   */
  flush(): void {
    this.cancel();
    if (this.pending.size === 0) return;
    const before = this.questionViews();
    for (const [id, input] of this.pending) {
      this.notes.delete(id);
      if (input) this.parseInto(input);
    }
    this.pending.clear();
    this.derived = this.derive();
    const after = this.questionViews();
    for (const id of new Set([...before.keys(), ...after.keys()])) {
      if (before.get(id) !== after.get(id)) this.emit(`question-updated:${id}`);
    }
    this.emit("index-updated");
  }

  /**
   * Stop the index: drop queued changes and listeners and cancel the pending flush. Call it
   * when the host unloads; the lookups stay readable.
   */
  dispose(): void {
    this.cancel();
    this.pending.clear();
    this.listeners.clear();
  }

  /**
   * Listen for an event.
   *
   * @param event - `index-updated` or `question-updated:<question id>`.
   * @param listener - Called after the change has been applied.
   * @returns A function that stops listening.
   */
  on(event: ResearchIndexEvent, listener: () => void): () => void {
    let set = this.listeners.get(event);
    if (!set) this.listeners.set(event, (set = new Set()));
    set.add(listener);
    return () => set.delete(listener);
  }

  /**
   * A research note by id.
   *
   * @param id - The note's id.
   * @returns The note, or undefined when it isn't a known research note.
   */
  note(id: NoteId): ResearchNote | undefined {
    return this.notes.get(id)?.note;
  }

  /**
   * Every research question, ordered by id.
   *
   * @returns The questions.
   */
  questions(): Question[] {
    return this.ofKind("research-question");
  }

  /**
   * Every claim, ordered by id.
   *
   * @returns The claims.
   */
  claims(): Claim[] {
    return this.ofKind("claim");
  }

  /**
   * Every source, ordered by id.
   *
   * @returns The sources.
   */
  sources(): Source[] {
    return this.ofKind("source");
  }

  /**
   * Every argument note, ordered by id.
   *
   * @returns The argument notes.
   */
  arguments(): ArgumentNote[] {
    return this.ofKind("argument");
  }

  /**
   * The claims that list a question in their `questions`.
   *
   * @param questionId - The question's id.
   * @returns The claims, ordered by id; empty for an unknown question.
   */
  claimsOf(questionId: NoteId): Claim[] {
    return this.derived.claimsByQuestion.get(questionId) ?? [];
  }

  /**
   * The evidence links to a claim, with their findings and sources.
   *
   * @param claimId - The claim's id.
   * @returns The entries, ordered by source id then written order; empty for an unknown claim.
   */
  evidenceFor(claimId: NoteId): EvidenceEntry[] {
    return this.derived.evidenceByClaim.get(claimId) ?? [];
  }

  /**
   * The root arguments of a claim: argument notes whose `claim` links to it.
   *
   * @param claimId - The claim's id.
   * @returns The arguments, ordered by id.
   */
  rootArgumentsOf(claimId: NoteId): ArgumentNote[] {
    return this.derived.rootsByClaim.get(claimId) ?? [];
  }

  /**
   * The parsed FAN of an argument note.
   *
   * @remarks
   * Parsed without outside context, so a child's references to its parent's labels show as
   * `FAN-ref` errors in its diagnostics; use {@link ResearchIndex.scopeOf} when checking a child.
   *
   * @param id - The note's id.
   * @returns The document, or undefined when the note isn't an argument note or has no FAN.
   */
  fanOf(id: NoteId): FanDocument | undefined {
    return this.notes.get(id)?.fan;
  }

  /**
   * The argument note an argument note's `parent` links to.
   *
   * @param id - The child's id.
   * @returns The parent's id, or undefined when there is no `parent` or it doesn't resolve to an
   *   argument note.
   */
  parentOf(id: NoteId): NoteId | undefined {
    return this.derived.parentByArgument.get(id);
  }

  /**
   * The claim a root argument's `claim` links to.
   *
   * @param id - The argument's id.
   * @returns The claim's id, or undefined when there is no `claim` or it doesn't resolve to one.
   */
  claimOf(id: NoteId): NoteId | undefined {
    return this.derived.claimByArgument.get(id);
  }

  /**
   * The child arguments of an argument note: those whose `parent` links to it.
   *
   * @param id - The parent's id.
   * @returns The children, ordered by id.
   */
  childrenOf(id: NoteId): ArgumentNote[] {
    return this.derived.childrenByArgument.get(id) ?? [];
  }

  /**
   * The note a parsed argument comes from.
   *
   * @param argument - An argument from {@link ResearchIndex.fanOf}.
   * @returns The note's id, or undefined for an argument the index didn't parse.
   */
  noteOfArgument(argument: Argument): NoteId | undefined {
    return this.derived.noteByArgument.get(argument);
  }

  /**
   * The root of an argument note's tree (§4.2).
   *
   * @param id - An argument note.
   * @returns The note itself when it has no `parent`, else the top of its parent chain;
   *   undefined when the chain loops or breaks.
   */
  rootOf(id: NoteId): NoteId | undefined {
    return rootOf(this, id);
  }

  /**
   * The labels and bindings an argument note inherits from its parent chain (§5.1).
   *
   * @param id - The note.
   * @returns The scope, to pass to `parse` as `externalLabels` and `externalBindings`.
   */
  scopeOf(id: NoteId): Scope {
    return scopeOf(this, id);
  }

  /**
   * The compound argument tree under an argument note, across notes (§3.4).
   *
   * @param id - The note at the top.
   * @returns The tree, or undefined when the note has no parsed argument.
   */
  argumentTree(id: NoteId): ArgumentTree | undefined {
    return argumentTree(this, id);
  }

  /**
   * The diagnostics of an argument note that need the vault: `FAN-link`, and `FAN-ref` for
   * findings (§3.3).
   *
   * @param id - The note.
   * @param doc - Its FAN as the editor holds it, parsed (ideally with {@link ResearchIndex.scopeOf}).
   * @returns The diagnostics, with offsets into `doc.text`.
   */
  checkArgument(id: NoteId, doc: FanDocument): ResearchDiagnostic[] {
    return checkArgument(this, id, doc);
  }

  /**
   * Hints on an argument note's bare premises, each offering to create a sub-argument for it
   * (§5.3).
   *
   * @param id - The note.
   * @param doc - Its FAN as the editor holds it, parsed.
   * @returns The hints, with offsets into `doc.text`; empty for a note that isn't an argument.
   */
  premiseHints(id: NoteId, doc: FanDocument): ResearchDiagnostic[] {
    return premiseHints(this, id, doc);
  }

  /**
   * A finding and its source, by finding id.
   *
   * @param id - The finding id.
   * @returns The entry, or undefined when no source lists the id.
   */
  finding(id: string): FindingEntry | undefined {
    return this.derived.findings.get(id);
  }

  /**
   * The argument notes that cite a finding: those whose FAN labels a premise or defeater with
   * the finding's id (ADR-0002).
   *
   * @remarks
   * Labels match as FAN compares them, ignoring case and spacing. A chunk that only refers to
   * the label (`{f-…}` alone) doesn't count. Built from the FAN the index already holds, so it
   * follows every change to an argument note. Doesn't check that a source lists the finding.
   *
   * @param id - The finding id.
   * @returns The citing arguments, ordered by argument note id and then as written; empty when no
   *   argument cites the id.
   */
  citingArguments(id: string): CitingArgument[] {
    return this.derived.citingByLabel.get(labelKey(id)) ?? [];
  }

  /**
   * Every finding id in use, for collision checks when making a new one.
   *
   * @returns The ids.
   */
  findingIds(): ReadonlySet<string> {
    return new Set(this.derived.findings.keys());
  }

  /**
   * Whether the host has loaded the vault yet; until then every lookup is empty.
   *
   * @returns True after the first `load`.
   */
  isLoaded(): boolean {
    return this.loaded;
  }

  /**
   * A note's title: its basename.
   *
   * @param id - The note's id.
   * @returns The title, or undefined for a note the index doesn't hold.
   */
  title(id: NoteId): string | undefined {
    return this.notes.get(id)?.basename;
  }

  /**
   * The evidence balance of a claim (§5.2).
   *
   * @param claimId - The claim's id.
   * @returns Supporting and contradicting weight and the link count per stance; all zero for an
   *   unknown claim.
   */
  balance(claimId: NoteId): Balance {
    return balanceOf(this.evidenceFor(claimId), this.scale);
  }

  /**
   * The research directions of a question: open defeaters, bare premises, thin and stale
   * evidence, evaluation disagreements, unaddressed contradictions and assessment mismatches
   * (§5.2).
   *
   * @param questionId - The question's id.
   * @param options - Thresholds and the current year.
   * @returns The directions, ordered by kind, then claim.
   */
  directions(questionId: NoteId, options: DirectionOptions): Direction[] {
    return directionsFor(
      this.claimsOf(questionId),
      (id) => this.evidenceFor(id),
      this.scale,
      options,
      (claim) => argumentDirections(this, claim, this.evidenceFor(claim)),
    );
  }

  /**
   * Counts that summarise a question: its claims and the evidence and arguments behind them.
   *
   * @param questionId - The question's id.
   * @returns The counts; all zero for an unknown question.
   */
  questionSummary(questionId: NoteId): QuestionSummary {
    const claims = this.claimsOf(questionId);
    const entries = claims.flatMap((c) => this.evidenceFor(c.id));
    const sources = new Map(entries.map((e) => [e.source.id, e.source]));
    const findingsWith = (stance: Stance): number =>
      new Set(entries.filter((e) => e.link.stance === stance).map((e) => e.finding.id)).size;
    return {
      claims: claims.length,
      sources: sources.size,
      findings: new Set(entries.map((e) => e.finding.id)).size,
      evaluations: [...sources.values()].filter(isEvaluation).length,
      supportingFindings: findingsWith("supports"),
      contradictingFindings: findingsWith("contradicts"),
      arguments: claims.reduce((sum, c) => sum + this.rootArgumentsOf(c.id).length, 0),
    };
  }

  /**
   * The most recently linked findings across the vault.
   *
   * @remarks
   * Evidence links carry no timestamp, so recency is the source note's modification time
   * (newest first; a source without one counts as oldest), and within one source a link lower in
   * the list counts as newer. Links whose claim doesn't resolve are left out.
   *
   * @param limit - The most links to return; must be ≥ 0.
   * @returns The links, newest first.
   */
  recentLinks(limit: number): RecentLink[] {
    const ranked: Ranked[] = [];
    for (const [claim, entries] of this.derived.evidenceByClaim) {
      for (const entry of entries) {
        ranked.push({
          link: { entry, claim },
          modified: this.notes.get(entry.source.id)?.modified ?? -Infinity,
          position: entry.source.evidence.indexOf(entry.link),
        });
      }
    }
    return ranked
      .sort(
        (a, b) =>
          b.modified - a.modified ||
          compare(a.link.entry.source.id, b.link.entry.source.id) ||
          b.position - a.position,
      )
      .slice(0, limit)
      .map((r) => r.link);
  }

  /**
   * Arguments with neither `claim` nor `parent`, so no tree reaches them (§4.1).
   *
   * @returns The arguments, ordered by id.
   */
  unattachedArguments(): ArgumentNote[] {
    return this.arguments().filter((a) => a.claim === undefined && a.parent === undefined);
  }

  /**
   * Every problem found while parsing notes and resolving their links.
   *
   * @returns The problems, ordered by note id.
   */
  problems(): Problem[] {
    const parsed = this.sorted().flatMap((e) => e.problems);
    return [...parsed, ...this.derived.problems].sort((a, b) => compare(a.note, b.note));
  }

  /**
   * Parse a note and keep it if it is a research note.
   *
   * @param input - The note.
   */
  private parseInto(input: NoteInput): void {
    const parsed = parseNote(input.id, input.properties, {
      basename: input.basename,
      weights: this.scale,
    });
    if (parsed.note) {
      const entry: Entry = {
        note: parsed.note,
        problems: parsed.problems,
        basename: input.basename,
      };
      if (input.modified !== undefined) entry.modified = input.modified;
      if (parsed.note.kind === "argument" && input.fan !== undefined) entry.fan = parse(input.fan);
      this.notes.set(input.id, entry);
    }
  }

  /**
   * The parsed notes ordered by id, so derived lists don't depend on the order of changes.
   *
   * @returns The entries.
   */
  private sorted(): Entry[] {
    return [...this.notes.values()].sort((a, b) => compare(a.note.id, b.note.id));
  }

  /**
   * The notes of one kind, ordered by id.
   *
   * @param kind - The note kind.
   * @returns The notes.
   */
  private ofKind<K extends NoteKind>(kind: K): Extract<ResearchNote, Record<"kind", K>>[] {
    return this.sorted()
      .map((e) => e.note)
      .filter((n): n is Extract<ResearchNote, Record<"kind", K>> => n.kind === kind);
  }

  /**
   * Derive every lookup from the parsed notes.
   *
   * @returns The lookups and the link problems.
   */
  private derive(): Derived {
    const lookups = emptyDerived();
    const notes = this.sorted().map((e) => e.note);
    const target: ResolveTarget = (link, from, property, kind) => {
      const id = this.options.resolve(link, from.id);
      const found = id === null ? undefined : this.notes.get(id)?.note;
      if (found?.kind === kind) return found.id;
      lookups.problems.push({
        note: from.id,
        property,
        message: found
          ? `${link} links to a note that is not a ${kindName(kind)}; it was ignored.`
          : `${link} doesn't link to an existing note; it was ignored.`,
      });
      return undefined;
    };
    for (const note of notes) {
      if (note.kind === "claim") {
        for (const q of note.questions) {
          const qid = target(q, note, "questions", "research-question");
          if (qid && !lookups.claimsByQuestion.get(qid)?.includes(note)) {
            push(lookups.claimsByQuestion, qid, note);
          }
        }
      } else if (note.kind === "argument") {
        this.deriveArgument(note, lookups, target);
      } else if (note.kind === "source") {
        this.deriveSource(note, lookups, target);
      }
    }
    return lookups;
  }

  /**
   * Add an argument note's claim, parent and parsed arguments to the lookups.
   *
   * @remarks
   * `claim` and `parent` are both followed even when a note has both (a `FAN-link` error), so
   * the note still shows up in the trees.
   *
   * @param note - The argument note.
   * @param lookups - The lookups being built.
   * @param target - Resolves a link to a note of a kind, recording a problem when it can't.
   */
  private deriveArgument(note: ArgumentNote, lookups: Derived, target: ResolveTarget): void {
    if (note.claim !== undefined) {
      const cid = target(note.claim, note, "claim", "claim");
      if (cid) {
        push(lookups.rootsByClaim, cid, note);
        lookups.claimByArgument.set(note.id, cid);
      }
    }
    if (note.parent !== undefined) {
      const pid = target(note.parent, note, "parent", "argument");
      if (pid) {
        lookups.parentByArgument.set(note.id, pid);
        push(lookups.childrenByArgument, pid, note);
      }
    }
    for (const argument of this.notes.get(note.id)?.fan?.arguments ?? []) {
      lookups.noteByArgument.set(argument, note.id);
      const conclusion = argument.conclusion?.label ?? argument.conclusion?.ref;
      const roles = [
        ["premise", argument.premises],
        ["defeater", argument.defeaters],
      ] as const;
      for (const [role, chunks] of roles) {
        for (const chunk of chunks) {
          // Every label goes in, not only finding ids: only finding ids are ever looked up, and
          // telling them apart here would need the source notes, which may not be parsed yet.
          if (chunk.label === undefined || chunk.ref !== undefined) continue;
          const citing: CitingArgument = { argument: note.id, role };
          if (conclusion !== undefined) citing.conclusion = conclusion;
          push(lookups.citingByLabel, labelKey(chunk.label), citing);
        }
      }
    }
  }

  /**
   * Add a source's findings and evidence links to the lookups.
   *
   * @param source - The source.
   * @param lookups - The lookups being built.
   * @param target - Resolves a link to a note of a kind, recording a problem when it can't.
   */
  private deriveSource(source: Source, lookups: Derived, target: ResolveTarget): void {
    const own = new Map<string, Finding>();
    for (const finding of source.findings) {
      const first = lookups.findings.get(finding.id);
      if (first) {
        // Leave out the duplicate's evidence links too, so evidenceFor and finding() agree.
        lookups.problems.push({
          note: source.id,
          property: "findings",
          message: `${finding.id} is also a finding of ${first.source.id}; this one and its evidence links were ignored.`,
        });
      } else {
        own.set(finding.id, finding);
        lookups.findings.set(finding.id, { finding, source });
      }
    }
    for (const link of source.evidence) {
      const cid = target(link.claim, source, "evidence", "claim");
      const finding = own.get(link.finding);
      if (cid && finding) push(lookups.evidenceByClaim, cid, { link, finding, source });
    }
  }

  /**
   * Each question's view (the question, its claims and their evidence) as a comparable string.
   *
   * @returns Views by question id.
   */
  private questionViews(): Map<NoteId, string> {
    const views = new Map<NoteId, string>();
    for (const q of this.questions()) {
      const claims = this.claimsOf(q.id).map((c) => [
        c,
        this.evidenceFor(c.id),
        this.rootArgumentsOf(c.id).flatMap((root) => this.treeNotes(root.id)),
      ]);
      views.set(q.id, JSON.stringify([q, claims]));
    }
    return views;
  }

  /**
   * The argument notes in a tree, with their FAN text, as plain data for {@link questionViews}.
   *
   * @param id - The note at the top.
   * @returns Each note in the tree (parents before children) with its FAN text.
   */
  private treeNotes(id: NoteId): [ArgumentNote, string | undefined][] {
    const out: [ArgumentNote, string | undefined][] = [];
    const seen = new Set<NoteId>();
    const visit = (nid: NoteId): void => {
      const note = this.notes.get(nid);
      if (seen.has(nid) || note?.note.kind !== "argument") return;
      seen.add(nid);
      out.push([note.note, note.fan?.text]);
      for (const child of this.childrenOf(nid)) visit(child.id);
    };
    visit(id);
    return out;
  }

  /** Start (or restart) the quiet period before queued changes apply. */
  private schedule(): void {
    this.cancel();
    this.scheduled = true;
    const timer = this.options.timer ?? GLOBAL_TIMER;
    this.timerHandle = timer.set(() => {
      this.scheduled = false;
      this.flush();
    }, this.options.debounceMs ?? 300);
  }

  /** Cancel a scheduled flush, if any. */
  private cancel(): void {
    if (!this.scheduled) return;
    (this.options.timer ?? GLOBAL_TIMER).clear(this.timerHandle);
    this.scheduled = false;
  }

  /**
   * Call an event's listeners.
   *
   * @param event - The event.
   */
  private emit(event: string): void {
    for (const listener of [...(this.listeners.get(event) ?? [])]) listener();
  }
}

/**
 * Empty lookups.
 *
 * @returns A fresh {@link Derived}.
 */
function emptyDerived(): Derived {
  return {
    claimsByQuestion: new Map(),
    evidenceByClaim: new Map(),
    rootsByClaim: new Map(),
    claimByArgument: new Map(),
    parentByArgument: new Map(),
    childrenByArgument: new Map(),
    noteByArgument: new Map(),
    findings: new Map(),
    citingByLabel: new Map(),
    problems: [],
  };
}

/**
 * Append to a list in a map, creating it when missing.
 *
 * @param map - The map.
 * @param key - The key.
 * @param value - The value to append.
 */
function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

/**
 * A note kind as words, for messages.
 *
 * @param kind - The kind.
 * @returns For example "research question".
 */
function kindName(kind: NoteKind): string {
  return kind === "research-question" ? "research question" : kind;
}
