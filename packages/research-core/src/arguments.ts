/**
 * Argument notes across the vault: cross-note trees, the labels and bindings a child inherits
 * from its parents, and the diagnostics that need the research index (`FAN-link`, and `FAN-ref`
 * for findings) (`docs/implementation-plan.md` §3.3, §3.4, §4.2, §4.4).
 *
 * @remarks
 * Pure functions over an {@link ArgumentLookup}, which `ResearchIndex` implements. Diagnostics and
 * fixes use offsets into the FAN text they were given, so every host maps them into its own
 * editor.
 */
import {
  buildGraph,
  isFindingLabelDefault,
  labelKey,
  replaceChunkText,
  type Argument,
  type ArgumentNode,
  type Binding,
  type Chunk,
  type Diagnostic,
  type FanDocument,
  type LinkedChild,
  type Span,
  type TextEdit,
} from "fan-core";
import type { Direction } from "./analysis";
import type { EvidenceEntry, FindingEntry } from "./ResearchIndex";
import type { ArgumentNote, NoteId, ResearchNote } from "./types";

/** What the argument functions need from the index. */
export interface ArgumentLookup {
  /** A research note by id. */
  note(id: NoteId): ResearchNote | undefined;
  /** The parsed FAN of an argument note. */
  fanOf(id: NoteId): FanDocument | undefined;
  /** The argument note an argument note's `parent` resolves to. */
  parentOf(id: NoteId): NoteId | undefined;
  /** The claim a root argument's `claim` resolves to. */
  claimOf(id: NoteId): NoteId | undefined;
  /** The argument notes whose `parent` resolves to a note, ordered by id. */
  childrenOf(id: NoteId): ArgumentNote[];
  /** The note an argument (from {@link ArgumentLookup.fanOf}) was parsed from. */
  noteOfArgument(argument: Argument): NoteId | undefined;
  /** A finding by id. */
  finding(id: string): FindingEntry | undefined;
  /** A note's title. */
  title(id: NoteId): string | undefined;
  /** The root arguments of a claim, ordered by id. */
  rootArgumentsOf(claimId: NoteId): ArgumentNote[];
}

/** What a child note inherits from its parents. */
export interface Scope {
  /** Every label defined in an ancestor's FAN. */
  labels: string[];
  /** Every binding made in an ancestor's FAN, nearest ancestor first. */
  bindings: Pick<Binding, "term" | "value">[];
}

/** A compound argument tree whose nodes can be traced back to their notes. */
export interface ArgumentTree {
  /** The root argument's node, with everything below it. */
  root: ArgumentNode;
  /** The note an argument in the tree comes from. */
  noteOf(argument: Argument): NoteId | undefined;
}

/** A quick fix: a button label and the edit it applies. */
export interface Fix {
  /** The button's text, such as "Sync conclusion to claim title". */
  label: string;
  /** The edit, in offsets into the checked FAN text. */
  edit: TextEdit;
}

/**
 * A quick fix that creates a sub-argument for a premise (a child note that develops it), instead
 * of editing the text. The host prompts for the new note's name.
 */
export interface DevelopFix {
  /** The button's text, such as `Create sub-argument for {P2}`. */
  label: string;
  /** The premise's label, as written. */
  premise: string;
}

/** A diagnostic from the research index, possibly with a quick fix. */
export interface ResearchDiagnostic extends Diagnostic {
  /** The text-edit fix offered; undefined when there is none. */
  fix?: Fix;
  /** The create-a-sub-argument fix offered; undefined when there is none. */
  develop?: DevelopFix;
}

/**
 * Walk up an argument note's `parent` chain.
 *
 * @param lookup - The index.
 * @param id - The note.
 * @returns The ancestors, nearest first; stops before a note already seen (a cycle).
 */
export function ancestorsOf(lookup: ArgumentLookup, id: NoteId): NoteId[] {
  const seen = new Set([id]);
  const out: NoteId[] = [];
  for (let p = lookup.parentOf(id); p !== undefined && !seen.has(p); p = lookup.parentOf(p)) {
    seen.add(p);
    out.push(p);
  }
  return out;
}

/**
 * The root of an argument note's tree.
 *
 * @param lookup - The index.
 * @param id - An argument note.
 * @returns The note itself when it has no `parent`; the top of its parent chain otherwise;
 *   undefined when the chain loops or a `parent` doesn't resolve.
 */
export function rootOf(lookup: ArgumentLookup, id: NoteId): NoteId | undefined {
  const note = lookup.note(id);
  if (note?.kind !== "argument") return undefined;
  const chain = [id, ...ancestorsOf(lookup, id)];
  const top = chain.at(-1)!;
  const topNote = lookup.note(top);
  if (topNote?.kind !== "argument") return undefined;
  // The chain stopped early: either the top's parent is broken, or it loops back.
  if (topNote.parent !== undefined) return undefined;
  return top;
}

/**
 * The labels and bindings an argument note inherits from its ancestors.
 *
 * @param lookup - The index.
 * @param id - The note.
 * @returns The scope; empty for a root or an unknown note.
 *
 * @example
 * ```ts
 * const { labels } = scopeOf(index, "Arguments/P1 – recall degrades.md");
 * // ["C1", "P1", "P2", "D1", …]: the root's labels the child may cite
 * ```
 */
export function scopeOf(lookup: ArgumentLookup, id: NoteId): Scope {
  const scope: Scope = { labels: [], bindings: [] };
  for (const ancestor of ancestorsOf(lookup, id)) {
    const doc = lookup.fanOf(ancestor);
    if (!doc) continue;
    for (const chunk of doc.blocks.flatMap((b) => b.chunks)) {
      if (chunk.label !== undefined) scope.labels.push(chunk.label);
    }
    for (const b of [...doc.leadingBindings, ...doc.arguments.flatMap((a) => a.bindings)]) {
      scope.bindings.push({ term: b.term, value: b.value });
    }
  }
  return scope;
}

/**
 * Build the compound argument tree under an argument note, across notes.
 *
 * @param lookup - The index.
 * @param id - The note whose argument is the top of the tree.
 * @returns The tree, or undefined when the note has no parsed argument.
 *
 * @example
 * ```ts
 * const tree = argumentTree(index, "Arguments/C1.md")!;
 * tree.noteOf(tree.root.premises[0]!.children[0]!.argument); // "Arguments/P1 – recall degrades.md"
 * ```
 */
export function argumentTree(lookup: ArgumentLookup, id: NoteId): ArgumentTree | undefined {
  const doc = lookup.fanOf(id);
  const top = doc?.arguments[0];
  if (!doc || !top) return undefined;
  const resolveChildren = (argument: Argument): LinkedChild[] => {
    const parent = lookup.noteOfArgument(argument);
    // Only a note's main argument has children in other notes.
    if (parent === undefined || lookup.fanOf(parent)?.arguments[0] !== argument) return [];
    return lookup.childrenOf(parent).flatMap((child) => {
      const childArgument = lookup.fanOf(child.id)?.arguments[0];
      if (!childArgument) return [];
      const link: LinkedChild = { argument: childArgument };
      if (child.supports !== undefined) link.supports = child.supports;
      if (child.addresses !== undefined) link.addresses = child.addresses;
      return [link];
    });
  };
  const root = buildGraph(doc, { resolveChildren }).find((node) => node.argument === top);
  return root && { root, noteOf: (argument) => lookup.noteOfArgument(argument) };
}

/**
 * Every node of a tree, parents before children, premises before defeaters.
 *
 * @param node - The top node.
 * @returns The nodes in depth-first order.
 */
export function nodesOf(node: ArgumentNode): ArgumentNode[] {
  return [
    node,
    ...node.premises.flatMap((p) => p.children.flatMap(nodesOf)),
    ...node.defeaters.flatMap((d) => d.counters.flatMap(nodesOf)),
  ];
}

/**
 * The argument-based research directions of a claim (§5.2): open defeaters and bare premises in
 * its root arguments' trees, and contradicting findings that no argument takes up.
 *
 * @remarks
 * A contradicting finding counts as taken up when its label is a defeater anywhere in the trees,
 * or appears in a counter-argument or below one. A claim without root arguments raises no
 * unaddressed contradiction, since there is no argument to add the defeater to.
 *
 * @param lookup - The index.
 * @param claim - The claim.
 * @param entries - The claim's evidence entries.
 * @returns Open defeaters and bare premises in tree order, then unaddressed contradictions in
 *   evidence order.
 *
 * @example
 * ```ts
 * argumentDirections(index, "Claims/Unsuitable.md", index.evidenceFor("Claims/Unsuitable.md"));
 * // [{ kind: "open-defeater", … }, { kind: "bare-premise", … }, { kind: "unaddressed-contradiction", … }]
 * ```
 */
export function argumentDirections(
  lookup: ArgumentLookup,
  claim: NoteId,
  entries: readonly EvidenceEntry[],
): Direction[] {
  const roots = lookup.rootArgumentsOf(claim).map((a) => a.id);
  const trees = roots.flatMap((id) => {
    const tree = argumentTree(lookup, id);
    return tree ? [tree] : [];
  });
  const out: Direction[] = [];
  const takenUp = new Set<string>();
  // Depth-first: a premise, then everything under it, then the next premise; then defeaters.
  const visit = (tree: ArgumentTree, node: ArgumentNode): void => {
    const argument = tree.noteOf(node.argument);
    for (const p of node.premises) {
      if (p.status === "bare" && argument !== undefined) {
        out.push(gap("bare-premise", claim, argument, p.chunk));
      }
      for (const child of p.children) visit(tree, child);
    }
    for (const d of node.defeaters) {
      if (d.chunk.label !== undefined) takenUp.add(labelKey(d.chunk.label));
      if (d.status === "open" && argument !== undefined) {
        out.push(gap("open-defeater", claim, argument, d.chunk));
      }
      for (const counter of d.counters) {
        for (const below of nodesOf(counter)) {
          for (const chunk of below.argument.blocks.flatMap((b) => b.chunks)) {
            const name = chunk.label ?? chunk.ref;
            if (name !== undefined) takenUp.add(labelKey(name));
          }
        }
        visit(tree, counter);
      }
    }
  };
  for (const tree of trees) visit(tree, tree.root);
  // Open defeaters come before bare premises; within each kind, tree order is kept.
  const ordered: Direction[] = [
    ...out.filter((d) => d.kind === "open-defeater"),
    ...out.filter((d) => d.kind === "bare-premise"),
  ];
  if (roots.length === 0) return ordered;
  const flagged = new Set<string>();
  for (const { link, finding, source } of entries) {
    if (link.stance !== "contradicts" || flagged.has(finding.id)) continue;
    if (takenUp.has(labelKey(finding.id))) continue;
    flagged.add(finding.id);
    ordered.push({
      kind: "unaddressed-contradiction",
      claim,
      finding: finding.id,
      source: source.id,
      roots,
    });
  }
  return ordered;
}

/**
 * Make an open-defeater or bare-premise direction.
 *
 * @param kind - Which.
 * @param claim - The claim.
 * @param argument - The argument note holding the chunk.
 * @param chunk - The defeater or premise.
 * @returns The direction.
 */
function gap(
  kind: "open-defeater" | "bare-premise",
  claim: NoteId,
  argument: NoteId,
  chunk: Chunk,
): Direction {
  const text = chunk.ref === undefined ? chunk.text : `{${chunk.ref}}`;
  return {
    kind,
    claim,
    argument,
    text,
    ...(chunk.label === undefined ? {} : { label: chunk.label }),
    ...(chunk.ref === undefined ? {} : { ref: chunk.ref }),
  };
}

/**
 * Check an argument note's FAN against the vault: its link properties (`FAN-link`) and the
 * findings it cites (`FAN-ref`).
 *
 * @remarks
 * The text may be the editor's live text rather than what the index last read; the note's
 * properties and its parents come from the index.
 *
 * `FAN-link`: both `claim` and `parent` (error); neither (warning, unattached); a `parent` that
 * doesn't resolve to an argument, `supports`/`addresses` naming a label the parent lacks, or
 * neither of them on a child (warnings); a supporting child whose conclusion isn't `{label}`
 * (warning); a root's conclusion that differs from its claim's title (hint, with a sync fix).
 * These are placed on the conclusion, or on the first chunk when there is none.
 *
 * `FAN-ref`: a finding label no source lists (warning); a finding label whose chunk text differs
 * from the finding's current text (hint, with an update fix). These are placed on the chunk.
 *
 * @param lookup - The index.
 * @param id - The note.
 * @param doc - Its FAN, parsed.
 * @returns The diagnostics, by position; empty when the note isn't an argument note.
 *
 * @example
 * ```ts
 * checkArgument(index, "Arguments/C1.md", parse("believing\n  Other\nis justified by these premises\n  A\n"));
 * // [{ code: "FAN-link", severity: "hint", message: "…", fix: { label: "Sync conclusion to claim title", … } }]
 * ```
 */
export function checkArgument(
  lookup: ArgumentLookup,
  id: NoteId,
  doc: FanDocument,
): ResearchDiagnostic[] {
  const note = lookup.note(id);
  if (note?.kind !== "argument") return [];
  const out: ResearchDiagnostic[] = [];
  const argument = doc.arguments[0];
  const conclusion = argument?.conclusion;
  const anchor: Span = conclusion?.span ??
    doc.blocks.flatMap((b) => b.chunks)[0]?.span ?? { start: 0, end: 0 };
  const link = (severity: Diagnostic["severity"], message: string, fix?: Fix): void => {
    out.push({ code: "FAN-link", severity, message, span: { ...anchor }, ...(fix ? { fix } : {}) });
  };

  if (note.claim !== undefined && note.parent !== undefined) {
    link(
      "error",
      "This argument has both `claim` and `parent`: a root argument concludes a claim, a child hangs off a parent. Remove one.",
    );
  } else if (note.claim === undefined && note.parent === undefined) {
    link(
      "warning",
      "This argument is unattached: give it a `claim` (a root argument) or a `parent` (a child).",
    );
  } else if (note.parent !== undefined) {
    checkChild(lookup, note, conclusion, link);
  } else {
    const claim = lookup.claimOf(id);
    const title = claim === undefined ? undefined : lookup.title(claim);
    if (title !== undefined && conclusion && conclusion.ref === undefined) {
      if (!sameText(conclusion.text, title)) {
        link("hint", `The conclusion differs from its claim's title, “${title}”.`, {
          label: "Sync conclusion to claim title",
          edit: replaceChunkText(conclusion, title),
        });
      }
    }
  }

  for (const chunk of doc.blocks.flatMap((b) => b.chunks)) checkFinding(lookup, chunk, out);
  return out.sort((a, b) => a.span.start - b.span.start || a.span.end - b.span.end);
}

/**
 * Hints on the bare premises of an argument note, each offering to create a sub-argument for it
 * (the `create sub-argument for {P2}` quick fix, §5.3).
 *
 * @remarks
 * A premise is bare when no child note supports its label and its label isn't a finding id, as
 * in the argument tree (§3.4). Premises without a label get no hint: a child's `supports` has
 * nothing to name. The text may be the editor's live text, so a premise typed a moment ago is
 * checked before the index has read it; the children come from the index. Kept apart from
 * {@link checkArgument}, whose diagnostics report problems, while a bare premise is only work
 * still to do.
 *
 * @param lookup - The index.
 * @param id - The note.
 * @param doc - Its FAN, parsed.
 * @returns One `FAN-link` hint per bare labelled premise of the note's argument, in text order;
 *   empty when the note isn't an argument note.
 *
 * @example
 * ```ts
 * premiseHints(index, "Arguments/Root.md", doc);
 * // [{ code: "FAN-link", severity: "hint", develop: { label: "Create sub-argument for {P2}", premise: "P2" }, … }]
 * ```
 */
export function premiseHints(
  lookup: ArgumentLookup,
  id: NoteId,
  doc: FanDocument,
): ResearchDiagnostic[] {
  if (lookup.note(id)?.kind !== "argument") return [];
  const supported = new Set(
    lookup.childrenOf(id).flatMap((c) => (c.supports === undefined ? [] : [labelKey(c.supports)])),
  );
  return (doc.arguments[0]?.premises ?? []).flatMap((chunk): ResearchDiagnostic[] => {
    const label = chunk.label;
    if (label === undefined || isFindingLabelDefault(label) || supported.has(labelKey(label))) {
      return [];
    }
    return [
      {
        code: "FAN-link",
        severity: "hint",
        message: `Premise {${label}} has no sub-argument or finding.`,
        span: { ...chunk.span },
        develop: { label: `Create sub-argument for {${label}}`, premise: label },
      },
    ];
  });
}

/**
 * Check a child argument's `parent`, `supports` and `addresses` against its parent.
 *
 * @param lookup - The index.
 * @param note - The child's properties.
 * @param conclusion - The child's conclusion, if any.
 * @param link - Reports a `FAN-link` diagnostic.
 */
function checkChild(
  lookup: ArgumentLookup,
  note: ArgumentNote,
  conclusion: Chunk | undefined,
  link: (severity: Diagnostic["severity"], message: string) => void,
): void {
  const parent = lookup.parentOf(note.id);
  if (parent === undefined) {
    link("warning", `\`parent\` (${note.parent}) doesn't link to an argument note.`);
    return;
  }
  const parentArgument = lookup.fanOf(parent)?.arguments[0];
  const has = (chunks: readonly Chunk[], label: string): boolean =>
    chunks.some((c) => c.label !== undefined && labelKey(c.label) === labelKey(label));
  if (note.supports !== undefined) {
    if (parentArgument && !has(parentArgument.premises, note.supports)) {
      link("warning", `The parent argument has no premise {${note.supports}}.`);
    }
    if (conclusion?.ref === undefined || labelKey(conclusion.ref) !== labelKey(note.supports)) {
      link(
        "warning",
        `This argument supports {${note.supports}}, so its conclusion should be \`{${note.supports}}\`.`,
      );
    }
  } else if (note.addresses !== undefined) {
    if (parentArgument && !has(parentArgument.defeaters, note.addresses)) {
      link("warning", `The parent argument has no defeater {${note.addresses}}.`);
    }
  } else {
    link(
      "warning",
      "This child has a parent but neither supports nor addresses: set one to the parent's premise or defeater label.",
    );
  }
}

/**
 * Check a chunk's finding label, if it has one.
 *
 * @param lookup - The index.
 * @param chunk - The chunk.
 * @param out - Diagnostics to append to.
 */
function checkFinding(lookup: ArgumentLookup, chunk: Chunk, out: ResearchDiagnostic[]): void {
  const name = chunk.label ?? chunk.ref;
  if (name === undefined || !isFindingLabelDefault(name)) return;
  const entry = lookup.finding(name);
  if (!entry) {
    out.push({
      code: "FAN-ref",
      severity: "warning",
      message: `{${name}} names a finding no source lists; it may have been deleted.`,
      span: { ...chunk.span },
    });
  } else if (chunk.ref === undefined && !sameText(chunk.text, entry.finding.text)) {
    out.push({
      code: "FAN-ref",
      severity: "hint",
      message: `The finding's text has changed in ${entry.source.citekey}: “${entry.finding.text}”.`,
      span: { ...chunk.span },
      fix: {
        label: "Update to the finding's text",
        edit: replaceChunkText(chunk, entry.finding.text),
      },
    });
  }
}

/**
 * Whether two texts say the same, ignoring bound-term marks, case, runs of whitespace and a
 * final period.
 *
 * @param a - A text.
 * @param b - Another text.
 * @returns True when they match.
 *
 * @example
 * ```ts
 * sameText("<Sparse attention> is unsuitable.", "sparse attention  is unsuitable"); // true
 * ```
 */
export function sameText(a: string, b: string): boolean {
  return normalize(a) === normalize(b);
}

/**
 * A chunk's text without FAN term marks, for use outside FAN (such as a note name).
 *
 * @param s - The text.
 * @returns It without `< >` and `/ /` marks, with whitespace collapsed and trimmed.
 *
 * @example
 * ```ts
 * withoutTermMarks("Recall /degrades/ at <long context>"); // "Recall degrades at long context"
 * ```
 */
export function withoutTermMarks(s: string): string {
  return s
    .replace(/<([^<>]*)>/g, "$1")
    .replace(/\/([^/\s][^/]*)\//g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Normalise a text for {@link sameText}.
 *
 * @param s - The text.
 * @returns It without `< >` and `/ /` marks, with whitespace collapsed, lower-cased, and without
 *   a final period.
 */
function normalize(s: string): string {
  return withoutTermMarks(s)
    .replace(/\s*\.$/, "")
    .toLowerCase();
}
