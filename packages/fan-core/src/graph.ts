/**
 * The compound-argument graph: links arguments through labels, works out premise and defeater
 * status, and lists the semantic rules (A–D) to review (`docs/implementation-plan.md` §3.4).
 *
 * @remarks
 * Within one text, a sub-argument whose conclusion is `{P1}` develops the premise labelled P1,
 * and an argument with a `% addresses {D1}` comment counters the defeater labelled D1. Children
 * in other notes come from the caller through {@link GraphOptions.resolveChildren}, so this module
 * still only ever sees parsed FAN.
 */
import type { Argument, Chunk, FanDocument, Strength } from "./ast";
import { isFindingLabelDefault, labelKey } from "./lexer";

/** An argument from elsewhere (another note) that hangs off a premise or defeater. */
export interface LinkedChild {
  /** The child argument. */
  argument: Argument;
  /** The label of the parent's premise this argument develops, if it develops one. */
  supports?: string;
  /** The label of the parent's defeater this argument counters, if it counters one. */
  addresses?: string;
}

/** Options for {@link buildGraph}. */
export interface GraphOptions {
  /**
   * Find an argument's children outside this text (the plugin looks up notes whose `parent` is
   * the argument's note). Called once per argument in the tree; defaults to none.
   */
  resolveChildren?: (argument: Argument) => readonly LinkedChild[];
  /** Whether a label is a finding label. Defaults to labels starting with `f-`. */
  isFindingLabel?: (label: string) => boolean;
}

/** Whether a premise has been argued for. */
export type PremiseStatus = "developed" | "bare";

/** Whether a defeater has been countered. */
export type DefeaterStatus = "addressed" | "open";

/** A premise in the tree. */
export interface PremiseNode {
  /** The premise chunk. */
  chunk: Chunk;
  /** `developed` if a sub-argument concludes it or it cites a finding; otherwise `bare`. */
  status: PremiseStatus;
  /** The finding label the premise carries, if any. */
  findingLabel?: string;
  /** Sub-arguments that conclude this premise. */
  children: ArgumentNode[];
}

/** A defeater in the tree. */
export interface DefeaterNode {
  /** The defeater chunk. */
  chunk: Chunk;
  /** `addressed` if a counter-argument addresses it; otherwise `open`. */
  status: DefeaterStatus;
  /** Counter-arguments that address this defeater. */
  counters: ArgumentNode[];
}

/** Counts for one argument on its own. */
export interface ArgumentSummary {
  /** Premises with no sub-argument and no finding label. */
  barePremises: number;
  /** Defeaters with no counter-argument. */
  openDefeaters: number;
  /** The reasoning strength; undefined when the argument has no reasoning block. */
  strength?: Strength;
}

/** A semantic rule (TM §4) to check by hand, with the chunks it applies to. */
export interface ReviewItem {
  /** The TM rule, or `counter` for the counter-argument check. */
  rule: "A" | "B" | "C.a" | "C.b" | "D" | "counter";
  /** The question for the reviewer. */
  question: string;
  /** The chunks to look at. */
  chunks: Chunk[];
}

/** Counts for an argument and everything below it in the tree. */
export interface TreeTotals {
  /** Premises with no sub-argument and no finding label. */
  barePremises: number;
  /** Defeaters with no counter-argument. */
  openDefeaters: number;
}

/** An argument in the tree, with its premises, defeaters and what hangs off them. */
export interface ArgumentNode {
  /** The argument. */
  argument: Argument;
  /** Its premises, in order. */
  premises: PremiseNode[];
  /** Its defeaters, in order. */
  defeaters: DefeaterNode[];
  /** Counts for this argument alone. */
  summary: ArgumentSummary;
  /** Bare premises and open defeaters in this argument and everything below it. */
  totals: TreeTotals;
  /** The semantic rules to review for this argument. */
  reviewItems: ReviewItem[];
}

/** Matches the plugin's counter-argument annotation, `% addresses {D2}`. */
const ADDRESSES = /^\s*addresses\s*\{([^{}]+)\}/i;

/**
 * Build the argument trees in a document.
 *
 * @remarks
 * Every argument that is not a sub-argument or counter-argument of another argument in the same
 * text is top-level. (Whether a top-level argument is a root argument, concluding a claim, is the
 * plugin's call.) Each argument appears at most once on any path, so reference cycles end
 * rather than loop.
 *
 * @param doc - A parsed document.
 * @param options - Children from outside the text, and the finding-label test.
 * @returns One tree per top-level argument, in source order.
 *
 * @example
 * ```ts
 * const [tree] = buildGraph(parse(text));
 * tree?.summary; // { barePremises: 1, openDefeaters: 0, strength: "justified" }
 * ```
 */
export function buildGraph(doc: FanDocument, options: GraphOptions = {}): ArgumentNode[] {
  const isFinding = options.isFindingLabel ?? isFindingLabelDefault;
  const resolve = options.resolveChildren ?? (() => []);

  // In-text links: conclusion `{P1}` develops premise P1; `% addresses {D1}` counters D1.
  const local: LinkedChild[] = [];
  for (const argument of doc.arguments) {
    const addresses = addressesLabel(argument);
    if (addresses !== undefined) local.push({ argument, addresses });
    else if (argument.conclusion?.ref !== undefined) {
      local.push({ argument, supports: argument.conclusion.ref });
    }
  }

  /**
   * Build the node for one argument and, recursively, its children.
   *
   * @param argument - The argument.
   * @param path - Arguments already on the path from the top of the tree (cycle guard).
   * @param countered - The defeater this argument counters, if it is a counter-argument.
   * @returns The node.
   */
  const build = (argument: Argument, path: Set<Argument>, countered?: Chunk): ArgumentNode => {
    const inner = new Set(path).add(argument);
    const ownLabels = new Set(
      [...argument.premises, ...argument.defeaters].flatMap((c) =>
        c.label === undefined ? [] : [labelKey(c.label)],
      ),
    );
    const children = [
      // A local link only attaches to an argument that has the label it names.
      ...local.filter((l) => ownLabels.has(labelKey(l.supports ?? l.addresses ?? ""))),
      ...resolve(argument),
    ].filter((l) => !inner.has(l.argument));

    const premises = argument.premises.map((chunk): PremiseNode => {
      const key = chunk.label === undefined ? undefined : labelKey(chunk.label);
      const developedBy = children
        .filter((c) => c.supports !== undefined && labelKey(c.supports) === key)
        .map((c) => build(c.argument, inner));
      const finding = chunk.label !== undefined && isFinding(chunk.label) ? chunk.label : undefined;
      const node: PremiseNode = {
        chunk,
        status: developedBy.length > 0 || finding !== undefined ? "developed" : "bare",
        children: developedBy,
      };
      if (finding !== undefined) node.findingLabel = finding;
      return node;
    });

    const defeaters = argument.defeaters.map((chunk): DefeaterNode => {
      const key = chunk.label === undefined ? undefined : labelKey(chunk.label);
      const counters = children
        .filter((c) => c.addresses !== undefined && labelKey(c.addresses) === key)
        .map((c) => build(c.argument, inner, chunk));
      return { chunk, status: counters.length > 0 ? "addressed" : "open", counters };
    });

    const summary: ArgumentSummary = {
      barePremises: premises.filter((p) => p.status === "bare").length,
      openDefeaters: defeaters.filter((d) => d.status === "open").length,
    };
    if (argument.reasoning) summary.strength = argument.reasoning.strength;

    const below = [...premises.flatMap((p) => p.children), ...defeaters.flatMap((d) => d.counters)];
    const totals: TreeTotals = {
      barePremises: summary.barePremises + sum(below.map((n) => n.totals.barePremises)),
      openDefeaters: summary.openDefeaters + sum(below.map((n) => n.totals.openDefeaters)),
    };

    return {
      argument,
      premises,
      defeaters,
      summary,
      totals,
      reviewItems: reviewItems(argument, countered),
    };
  };

  const attached = new Set<Argument>();
  for (const argument of doc.arguments) {
    for (const link of local) {
      const key = labelKey(link.supports ?? link.addresses ?? "");
      const has = [...argument.premises, ...argument.defeaters].some(
        (c) => c.label !== undefined && labelKey(c.label) === key,
      );
      if (has && link.argument !== argument) attached.add(link.argument);
    }
  }
  return doc.arguments.filter((a) => !attached.has(a)).map((a) => build(a, new Set()));
}

/**
 * The defeater label an argument's `% addresses {D1}` comment names.
 *
 * @param argument - The argument.
 * @returns The label, trimmed, from its first such comment; undefined when it has none.
 *
 * @example
 * ```ts
 * addressesLabel(parse("% addresses {D1}\nbelieving\n  A").arguments[0]); // "D1"
 * ```
 */
export function addressesLabel(argument: Argument): string | undefined {
  return argument.comments.map((c) => ADDRESSES.exec(c.text)?.[1]?.trim()).find(Boolean);
}

/**
 * List the semantic rules (TM §4) that apply to an argument, as review questions.
 *
 * @param argument - The argument.
 * @param countered - The defeater it counters, if it is a counter-argument.
 * @returns The review items in rule order.
 *
 * @example
 * ```ts
 * reviewItems(argument).map((r) => r.rule); // ["A", "B", "C.a", "C.b"]
 * ```
 */
export function reviewItems(argument: Argument, countered?: Chunk): ReviewItem[] {
  const items: ReviewItem[] = [];
  if (argument.conclusion) {
    items.push({
      rule: "A",
      question: "Is the conclusion a proposition: a statement that can be true or false?",
      chunks: [argument.conclusion],
    });
  }
  const propositions = [...argument.premises, ...argument.defeaters];
  if (propositions.length > 0) {
    items.push({
      rule: "B",
      question:
        "Is every premise and defeater a proposition: a statement that can be true or false?",
      chunks: propositions,
    });
  }
  const reasoning = argument.reasoning;
  if (reasoning?.kind === "explicit" && reasoning.text) {
    items.push({
      rule: "C.a",
      question: "Does the reasoning explain why the premises are enough to believe the conclusion?",
      chunks: [reasoning.text],
    });
  }
  if (reasoning) {
    items.push({
      rule: "C.b",
      question:
        reasoning.strength === "required"
          ? "“Required” claims the premises guarantee the conclusion. Do they, if true?"
          : "“Justified” claims the premises support but don't guarantee the conclusion. Is that the right strength?",
      chunks: reasoning.kind === "explicit" && reasoning.text ? [reasoning.text] : [],
    });
  }
  if (argument.bindings.length > 0) {
    items.push({
      rule: "D",
      question:
        "Does each binding define its term, name something real, or point to where the term is defined?",
      chunks: argument.blocks.filter((b) => b.heading?.kind === "with").flatMap((b) => b.chunks),
    });
  }
  if (countered) {
    items.push({
      rule: "counter",
      question: `Does the conclusion negate or neutralise the defeater “${countered.text}”?`,
      chunks: argument.conclusion ? [argument.conclusion, countered] : [countered],
    });
  }
  return items;
}

/**
 * Add up numbers.
 *
 * @param values - The numbers.
 * @returns Their sum (0 for none).
 */
function sum(values: readonly number[]): number {
  return values.reduce((a, b) => a + b, 0);
}
