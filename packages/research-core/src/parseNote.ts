/**
 * Turn one note's properties (a plain object, however the host stores them) into the typed
 * research model, tolerating mistakes (`docs/implementation-plan.md` §4.1, §4.3).
 *
 * @remarks
 * Badly formed values never fail the parse. An unknown enum value falls back to its default; a
 * badly formed finding or evidence link is left out. Either way a {@link Problem} says what
 * happened, so the host can show it.
 */
import { isObject } from "./isObject";
import {
  ASSESSMENTS,
  DEFAULT_WEIGHTS,
  FORM_VERDICTS,
  STANCES,
  type ArgumentNote,
  type Claim,
  type EvidenceLink,
  type Finding,
  type NoteId,
  type Problem,
  type ResearchNote,
  type Source,
} from "./types";

/** Options for {@link parseNote}. */
export interface ParseOptions {
  /** The note's name without folder or extension; a source's citekey defaults to it. */
  basename: string;
  /** The weight scale, weakest first; defaults to {@link DEFAULT_WEIGHTS}. */
  weights?: readonly string[];
}

/** The result of {@link parseNote}. */
export interface ParsedNote {
  /** The note, or null when its `type` is not a research note type. */
  note: ResearchNote | null;
  /** What was wrong and worked around; empty for a clean note. */
  problems: Problem[];
}

/** Properties as an indexable object. */
type Props = Record<string, unknown>;

/**
 * Parse a note's properties into the research model.
 *
 * @param id - The note's id, copied into the model and into each problem.
 * @param properties - The note's properties; anything that isn't an object counts as none.
 * @param options - The note's basename and the weight scale.
 * @returns The typed note (null when it isn't a research note) and the problems found.
 *
 * @example
 * ```ts
 * const { note } = parseNote("Claims/C.md", { type: "claim" }, { basename: "C" });
 * // note: { kind: "claim", id: "Claims/C.md", questions: [], assessment: "unassessed" }
 * ```
 */
export function parseNote(id: NoteId, properties: unknown, options: ParseOptions): ParsedNote {
  const problems: Problem[] = [];
  if (!isObject(properties)) return { note: null, problems };
  const ctx: Ctx = { id, props: properties, problems };
  switch (properties["type"]) {
    case "research-question":
      return {
        note: { kind: "research-question", id, ...opt("status", str(properties["status"])) },
        problems,
      };
    case "claim":
      return { note: parseClaim(ctx), problems };
    case "source":
      return { note: parseSource(ctx, options), problems };
    case "argument":
      return { note: parseArgument(ctx), problems };
    default:
      return { note: null, problems };
  }
}

/** What every per-type parser needs. */
interface Ctx {
  /** The note's id. */
  id: NoteId;
  /** Its properties. */
  props: Props;
  /** Problems found so far; parsers append to it. */
  problems: Problem[];
}

/**
 * Parse a claim note.
 *
 * @param ctx - The note being parsed.
 * @returns The claim.
 */
function parseClaim(ctx: Ctx): Claim {
  return {
    kind: "claim",
    id: ctx.id,
    questions: strList(ctx, "questions"),
    assessment: oneOf(ctx, "assessment", ASSESSMENTS, "unassessed"),
  };
}

/**
 * Parse an argument note's link properties.
 *
 * @param ctx - The note being parsed.
 * @returns The argument note.
 */
function parseArgument(ctx: Ctx): ArgumentNote {
  const p = ctx.props;
  return {
    kind: "argument",
    id: ctx.id,
    ...opt("claim", str(p["claim"])),
    ...opt("parent", str(p["parent"])),
    ...opt("supports", str(p["supports"])),
    ...opt("addresses", str(p["addresses"])),
    formVerdict: oneOf(ctx, "fan-verdict", FORM_VERDICTS, "unreviewed"),
  };
}

/**
 * Parse a source note with its findings and evidence links.
 *
 * @param ctx - The note being parsed.
 * @param options - Basename (citekey fallback) and weight scale.
 * @returns The source.
 */
function parseSource(ctx: Ctx, options: ParseOptions): Source {
  const p = ctx.props;
  const findings = parseFindings(ctx);
  const year = p["year"];
  const yearNum = typeof year === "string" && /^\d+$/.test(year.trim()) ? Number(year) : year;
  return {
    kind: "source",
    id: ctx.id,
    citekey: str(p["citekey"]) ?? options.basename,
    ...opt("sourceType", str(p["source-type"])),
    authors: strList(ctx, "authors"),
    ...opt("year", Number.isInteger(yearNum) ? (yearNum as number) : undefined),
    ...opt("doi", str(p["doi"])),
    ...opt("quality", str(p["quality"])),
    ...opt("method", str(p["method"])),
    ...opt("result", str(p["result"])),
    ...opt("confidence", str(p["confidence"])),
    findings,
    evidence: parseEvidence(
      ctx,
      new Set(findings.map((f) => f.id)),
      options.weights ?? DEFAULT_WEIGHTS,
    ),
  };
}

/**
 * Parse the `findings` list, leaving out entries without an id or text.
 *
 * @param ctx - The note being parsed.
 * @returns The well-formed findings.
 */
function parseFindings(ctx: Ctx): Finding[] {
  const out: Finding[] = [];
  list(ctx, "findings").forEach((entry, i) => {
    const id = isObject(entry) ? str(entry["id"]) : undefined;
    const text = isObject(entry) ? str(entry["text"]) : undefined;
    if (!isObject(entry) || !id || !text) {
      problem(ctx, "findings", `Finding ${i + 1} needs an id and a text; it was skipped.`);
      return;
    }
    out.push({ id, text, ...opt("locator", str(entry["locator"])), source: ctx.id });
  });
  return out;
}

/**
 * Parse the `evidence` list, leaving out links that are incomplete, use unknown values, or cite
 * a finding this source doesn't have.
 *
 * @param ctx - The note being parsed.
 * @param findingIds - The ids of this source's well-formed findings.
 * @param weights - The configured weight scale.
 * @returns The well-formed evidence links.
 */
function parseEvidence(
  ctx: Ctx,
  findingIds: ReadonlySet<string>,
  weights: readonly string[],
): EvidenceLink[] {
  const out: EvidenceLink[] = [];
  list(ctx, "evidence").forEach((entry, i) => {
    const skip = (why: string): void =>
      problem(ctx, "evidence", `Evidence link ${i + 1} ${why}; it was skipped.`);
    if (!isObject(entry)) return skip("is not a set of properties");
    const finding = str(entry["finding"]);
    const claim = str(entry["claim"]);
    const stance = entry["stance"];
    const weight = entry["weight"];
    if (!finding || !claim) return skip("needs a finding and a claim");
    if (!findingIds.has(finding)) return skip(`cites ${finding}, which this source doesn't list`);
    if (!includes(STANCES, stance)) return skip(`has an unknown stance "${String(stance)}"`);
    if (!includes(weights, weight)) return skip(`has an unknown weight "${String(weight)}"`);
    out.push({
      finding,
      claim,
      stance,
      weight,
      ...opt("note", str(entry["note"])),
      source: ctx.id,
    });
  });
  return out;
}

/**
 * Read an enum property, falling back to a default (with a problem when a value was written).
 *
 * @param ctx - The note being parsed.
 * @param key - The property name.
 * @param values - The allowed values.
 * @param fallback - The value used when the property is missing or unknown.
 * @returns The property's value or the fallback.
 */
function oneOf<T extends string>(ctx: Ctx, key: string, values: readonly T[], fallback: T): T {
  const value = ctx.props[key];
  if (value === undefined || value === null || value === "") return fallback;
  if (includes(values, value)) return value;
  problem(ctx, key, `Unknown ${key} "${String(value)}"; read as "${fallback}".`);
  return fallback;
}

/**
 * Read a list property; a lone value counts as a list of one, anything else is reported.
 *
 * @param ctx - The note being parsed.
 * @param key - The property name.
 * @returns The list, empty when the property is missing or not a list.
 */
function list(ctx: Ctx, key: string): unknown[] {
  const value = ctx.props[key];
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) return value;
  if (key === "findings" || key === "evidence") {
    problem(ctx, key, `${key} should be a list; it was ignored.`);
    return [];
  }
  return [value];
}

/**
 * Read a list of strings, dropping (and reporting) entries that aren't text.
 *
 * @param ctx - The note being parsed.
 * @param key - The property name.
 * @returns The strings in written order.
 */
function strList(ctx: Ctx, key: string): string[] {
  const out: string[] = [];
  for (const entry of list(ctx, key)) {
    // Strictly text: a number in `questions` or `authors` is a typo, not a link or a name.
    const s = typeof entry === "string" ? str(entry) : undefined;
    if (s === undefined) problem(ctx, key, `An entry of ${key} is not text; it was skipped.`);
    else out.push(s);
  }
  return out;
}

/**
 * Record a problem.
 *
 * @param ctx - The note being parsed.
 * @param property - The property at fault.
 * @param message - What happened.
 */
function problem(ctx: Ctx, property: string, message: string): void {
  ctx.problems.push({ note: ctx.id, property, message });
}

/**
 * A non-empty trimmed string, or a number written as text (YAML reads `doi: 10` as a number).
 *
 * @param value - Any property value.
 * @returns The text, or undefined for anything else.
 */
function str(value: unknown): string | undefined {
  if (typeof value === "number") return String(value);
  if (typeof value !== "string") return undefined;
  const t = value.trim();
  return t === "" ? undefined : t;
}

/**
 * An optional property as a spreadable object, so `exactOptionalPropertyTypes` holds.
 *
 * @param key - The property name.
 * @param value - The value; undefined leaves the property out.
 * @returns `{ [key]: value }`, or `{}` when value is undefined.
 */
function opt<K extends string, V>(key: K, value: V | undefined): { [P in K]?: V } {
  return value === undefined ? {} : ({ [key]: value } as { [P in K]?: V });
}

/**
 * Whether a value is one of a list of allowed values.
 *
 * @param values - The allowed values.
 * @param value - Any value.
 * @returns True when it is in the list (a type guard).
 */
function includes<T>(values: readonly T[], value: unknown): value is T {
  return (values as readonly unknown[]).includes(value);
}
