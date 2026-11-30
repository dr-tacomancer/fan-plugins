/**
 * Host-neutral display models for the argument views: the argument tree (mockup 3), the review
 * panel's checklist, and the FAN panel's findings builder (`docs/implementation-plan.md` §5.2).
 *
 * @remarks
 * Like `views.ts`, these hold the rows, wording and actions a view shows, so every host shows the
 * same thing; the host renders them and carries out the actions.
 */
import {
  labelKey,
  reviewItems,
  type ArgumentNode,
  type Chunk,
  type FanDocument,
  type ReviewItem,
} from "fan-core";
import type { ArgumentTree } from "./arguments";
import type { ResearchIndex } from "./ResearchIndex";
import type { FormVerdict, NoteId } from "./types";
import type { ActionButton } from "./views";

/** A finding a chunk cites through its label. */
export interface FindingRef {
  /** The finding's id. */
  id: string;
  /** The finding's text. */
  text: string;
  /** The citekey of the source that reports it. */
  citekey: string;
  /** The source note. */
  source: NoteId;
}

/** A premise in the tree view. */
export interface TreePremise {
  /** Its label; undefined when it has none. */
  label?: string;
  /** Its text. */
  text: string;
  /** `developed` (a sub-argument or a finding) or `bare`. */
  status: "developed" | "bare";
  /** The finding it cites; undefined when it cites none or the finding is unknown. */
  finding?: FindingRef;
  /** The sub-arguments that develop it. */
  children: TreeArgument[];
  /** "Develop premise" for a bare premise with a label; otherwise empty. */
  actions: ActionButton[];
}

/** A defeater in the tree view. */
export interface TreeDefeater {
  /** Its label; undefined when it has none. */
  label?: string;
  /** Its text. */
  text: string;
  /** `addressed` (a counter-argument) or `open`. */
  status: "addressed" | "open";
  /** The finding it cites; undefined when it cites none or the finding is unknown. */
  finding?: FindingRef;
  /** The counter-arguments that address it. */
  counters: TreeArgument[];
  /** "Write counter-argument" for an open defeater with a label; otherwise empty. */
  actions: ActionButton[];
}

/** One argument in the tree view. */
export interface TreeArgument {
  /** The note it comes from; undefined if unknown. */
  note?: NoteId;
  /** The conclusion's label; undefined when it has none. */
  label?: string;
  /** The conclusion's text, or `{P1}` for a conclusion that refers to a label. */
  conclusion: string;
  /** The reasoning, e.g. "justified by these premises (non-deductive)"; undefined if missing. */
  reasoning?: string;
  /** The note's form verdict, for the note's main argument; undefined otherwise. */
  verdict?: FormVerdict;
  /** Its premises, in order. */
  premises: TreePremise[];
  /** Its defeaters, in order. */
  defeaters: TreeDefeater[];
}

/** Everything the argument tree view shows. */
export interface ArgumentTreeModel {
  /** The note at the top of the tree. */
  root: NoteId;
  /** Its title. */
  title: string;
  /** The top argument, with everything below it. */
  node: TreeArgument;
}

/** One semantic-rule question in the review checklist. */
export interface ReviewRow {
  /** The TM rule, or `counter` for the counter-argument check. */
  rule: ReviewItem["rule"];
  /** The question for the reviewer. */
  question: string;
  /** The text of the chunks to look at. */
  chunks: string[];
}

/** Everything the review panel shows for one argument note. */
export interface ReviewModel {
  /** The argument note. */
  note: NoteId;
  /** Its title. */
  title: string;
  /** Its current form verdict. */
  verdict: FormVerdict;
  /** The checklist, in rule order. */
  items: ReviewRow[];
}

/** A finding the builder offers to insert. */
export interface BuilderFinding extends FindingRef {
  /** True when the note's FAN already cites it. */
  cited: boolean;
}

/** Everything the FAN panel's findings builder shows for one argument note. */
export interface FindingsBuilderModel {
  /** The claim at the root of the note's tree. */
  claim: NoteId;
  /** Findings that support the claim, offered as premises. */
  premises: BuilderFinding[];
  /** Findings that contradict the claim, offered as defeaters. */
  defeaters: BuilderFinding[];
}

/**
 * Build the argument tree view for an argument note and everything below it.
 *
 * @param index - The research index.
 * @param id - The note at the top (the host usually passes `index.rootOf(note)`).
 * @returns The model, or undefined when the note has no parsed argument.
 *
 * @example
 * ```ts
 * const model = argumentTreeModel(index, "Arguments/C1.md")!;
 * model.node.premises.map((p) => p.status); // ["developed", "bare"]
 * ```
 */
export function argumentTreeModel(index: ResearchIndex, id: NoteId): ArgumentTreeModel | undefined {
  const tree = index.argumentTree(id);
  if (!tree) return undefined;
  return { root: id, title: index.title(id) ?? id, node: treeArgument(index, tree, tree.root) };
}

/**
 * Build the review checklist for an argument note's argument.
 *
 * @remarks
 * Bindings written before `believing` count for Rule D. A note that addresses a defeater also
 * gets the counter-argument question, quoting the parent's defeater.
 *
 * @param index - The research index.
 * @param id - The argument note.
 * @returns The model, or undefined when the note has no parsed argument.
 *
 * @example
 * ```ts
 * reviewModel(index, "Arguments/C1.md")?.items.map((i) => i.rule);
 * // ["A", "B", "C", "D", "counter"]
 * ```
 */
export function reviewModel(index: ResearchIndex, id: NoteId): ReviewModel | undefined {
  const note = index.note(id);
  const doc = index.fanOf(id);
  const argument = doc?.arguments[0];
  if (note?.kind !== "argument" || !doc || !argument) return undefined;
  const leading = doc.blocks.filter(
    (b) => b.heading?.kind === "with" && b.span.start < argument.span.start,
  );
  const withLeading = {
    ...argument,
    bindings: [...doc.leadingBindings, ...argument.bindings],
    blocks: [...leading, ...argument.blocks],
  };
  const parent = index.parentOf(id);
  const countered =
    note.addresses === undefined || parent === undefined
      ? undefined
      : index
          .fanOf(parent)
          ?.arguments[0]?.defeaters.find(
            (d) => d.label !== undefined && labelKey(d.label) === labelKey(note.addresses!),
          );
  return {
    note: id,
    title: index.title(id) ?? id,
    verdict: note.formVerdict,
    items: reviewItems(withLeading, countered).map((item) => ({
      rule: item.rule,
      question: item.question,
      chunks: item.chunks.map(chunkText),
    })),
  };
}

/**
 * Build the FAN panel's findings builder for an argument note: the findings linked to the claim
 * at the root of its tree.
 *
 * @param index - The research index.
 * @param id - The argument note.
 * @param doc - The note's FAN as the editor holds it, to mark cited findings; defaults to the
 *   index's copy.
 * @returns The model, or undefined when the note's tree reaches no claim.
 *
 * @example
 * ```ts
 * findingsBuilderModel(index, "Arguments/P1 – recall degrades.md")?.defeaters.map((f) => f.label);
 * // ["f-lee2025-k3x9", "f-eval-recall-64k-q81z"]: contradicting findings, offered as defeaters
 * ```
 */
export function findingsBuilderModel(
  index: ResearchIndex,
  id: NoteId,
  doc: FanDocument | undefined = index.fanOf(id),
): FindingsBuilderModel | undefined {
  const root = index.rootOf(id);
  const claim = root === undefined ? undefined : index.claimOf(root);
  if (claim === undefined) return undefined;
  const cited = new Set(
    (doc?.blocks ?? []).flatMap((b) =>
      b.chunks.flatMap((c) => [c.label, c.ref].flatMap((l) => (l ? [labelKey(l)] : []))),
    ),
  );
  const model: FindingsBuilderModel = { claim, premises: [], defeaters: [] };
  const seen = new Set<string>();
  for (const { link, finding, source } of index.evidenceFor(claim)) {
    const list =
      link.stance === "supports"
        ? model.premises
        : link.stance === "contradicts"
          ? model.defeaters
          : undefined;
    if (!list || seen.has(`${link.stance}:${finding.id}`)) continue;
    seen.add(`${link.stance}:${finding.id}`);
    list.push({
      id: finding.id,
      text: finding.text,
      citekey: source.citekey,
      source: source.id,
      cited: cited.has(labelKey(finding.id)),
    });
  }
  return model;
}

/**
 * Turn a graph node into a tree-view argument.
 *
 * @param index - The research index.
 * @param tree - The tree, to trace nodes to notes.
 * @param node - The node.
 * @returns The view row, with its children.
 */
function treeArgument(index: ResearchIndex, tree: ArgumentTree, node: ArgumentNode): TreeArgument {
  const argument = node.argument;
  const note = tree.noteOf(argument);
  const out: TreeArgument = {
    conclusion: argument.conclusion ? chunkText(argument.conclusion) : "",
    premises: [],
    defeaters: [],
  };
  if (note !== undefined) out.note = note;
  if (argument.conclusion?.label !== undefined) out.label = argument.conclusion.label;
  const reasoning = argument.reasoning;
  if (reasoning) {
    const how =
      reasoning.kind === "implicit"
        ? "by these premises"
        : `by applying ${reasoning.text ? chunkText(reasoning.text) : "…"}`;
    out.reasoning = `${reasoning.strength} ${how} (${reasoning.strength === "required" ? "deductive" : "non-deductive"})`;
  }
  const noteData = note === undefined ? undefined : index.note(note);
  if (noteData?.kind === "argument" && index.fanOf(noteData.id)?.arguments[0] === argument) {
    out.verdict = noteData.formVerdict;
  }

  out.premises = node.premises.map((p) => {
    const row: TreePremise = {
      text: chunkText(p.chunk),
      status: p.status,
      children: p.children.map((c) => treeArgument(index, tree, c)),
      actions: [],
    };
    decorate(index, row, p.chunk);
    if (p.status === "bare" && p.chunk.label !== undefined && note !== undefined) {
      row.actions.push({
        label: "Develop premise",
        action: { kind: "develop-premise", argument: note, label: p.chunk.label },
      });
    }
    return row;
  });
  out.defeaters = node.defeaters.map((d) => {
    const row: TreeDefeater = {
      text: chunkText(d.chunk),
      status: d.status,
      counters: d.counters.map((c) => treeArgument(index, tree, c)),
      actions: [],
    };
    decorate(index, row, d.chunk);
    if (d.status === "open" && d.chunk.label !== undefined && note !== undefined) {
      row.actions.push({
        label: "Write counter-argument",
        action: { kind: "counter-defeater", argument: note, label: d.chunk.label },
      });
    }
    return row;
  });
  return out;
}

/**
 * Set a premise or defeater row's label and the finding it cites.
 *
 * @param index - The research index.
 * @param row - The row to fill in.
 * @param chunk - Its chunk.
 */
function decorate(index: ResearchIndex, row: TreePremise | TreeDefeater, chunk: Chunk): void {
  if (chunk.label === undefined) return;
  row.label = chunk.label;
  const entry = index.finding(chunk.label);
  if (entry) {
    row.finding = {
      id: entry.finding.id,
      text: entry.finding.text,
      citekey: entry.source.citekey,
      source: entry.source.id,
    };
  }
}

/**
 * A chunk's text for display.
 *
 * @param chunk - The chunk.
 * @returns Its text, or `{label}` for a chunk that only refers to a label.
 */
function chunkText(chunk: Chunk): string {
  return chunk.ref === undefined ? chunk.text : `{${chunk.ref}}`;
}
