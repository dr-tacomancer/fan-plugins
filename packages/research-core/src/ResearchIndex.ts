/**
 * The in-memory research index: questions ↔ claims ↔ evidence ↔ arguments, built from note
 * properties only (`docs/implementation-plan.md` §4.5, §5.1).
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
} from "./types";

/** One note as the host hands it over: id, name and properties, never the body. */
export interface NoteInput {
  /** The note's opaque id. */
  id: NoteId;
  /** The note's name without folder or extension. */
  basename: string;
  /** The note's properties as the host parsed them (any shape); undefined when it has none. */
  properties: unknown;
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
  /** The weight scale, weakest first; defaults to `DEFAULT_WEIGHTS`. */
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

/** Events the index emits: `index-updated`, or `question-updated:<question id>`. */
export type ResearchIndexEvent = "index-updated" | `question-updated:${string}`;

/** A parsed note with the problems found while parsing it. */
interface Entry {
  /** The note. */
  note: ResearchNote;
  /** Its parse problems. */
  problems: Problem[];
}

/** Everything derived from the parsed notes. */
interface Derived {
  /** Claims by the question they serve. */
  claimsByQuestion: Map<NoteId, Claim[]>;
  /** Evidence entries by claim. */
  evidenceByClaim: Map<NoteId, EvidenceEntry[]>;
  /** Root arguments by claim. */
  rootsByClaim: Map<NoteId, ArgumentNote[]>;
  /** Findings by id. */
  findings: Map<string, FindingEntry>;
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
export class ResearchIndex {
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

  /**
   * Create an empty index.
   *
   * @param options - Link resolution, weight scale, debounce delay and timer.
   */
  constructor(private readonly options: ResearchIndexOptions) {}

  /**
   * Replace the whole index with these notes, at once (no debounce), and emit `index-updated`.
   *
   * @param notes - Every note of the vault; notes that aren't research notes are skipped.
   */
  load(notes: Iterable<NoteInput>): void {
    this.cancel();
    this.pending.clear();
    this.notes.clear();
    for (const input of notes) this.parseInto(input);
    this.derived = this.derive();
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
   * A finding and its source, by finding id.
   *
   * @param id - The finding id.
   * @returns The entry, or undefined when no source lists the id.
   */
  finding(id: string): FindingEntry | undefined {
    return this.derived.findings.get(id);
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
      ...(this.options.weights ? { weights: this.options.weights } : {}),
    });
    if (parsed.note) this.notes.set(input.id, { note: parsed.note, problems: parsed.problems });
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
      } else if (note.kind === "argument" && note.claim !== undefined) {
        const cid = target(note.claim, note, "claim", "claim");
        if (cid) push(lookups.rootsByClaim, cid, note);
      } else if (note.kind === "argument" && note.parent !== undefined) {
        target(note.parent, note, "parent", "argument");
      } else if (note.kind === "source") {
        this.deriveSource(note, lookups, target);
      }
    }
    return lookups;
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
      const claims = this.claimsOf(q.id).map((c) => [c, this.evidenceFor(c.id)]);
      views.set(q.id, JSON.stringify([q, claims]));
    }
    return views;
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
    findings: new Map(),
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
 * Compare two ids by code unit, for a stable order independent of locale.
 *
 * @param a - First id.
 * @param b - Second id.
 * @returns Negative, zero or positive.
 */
function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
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
