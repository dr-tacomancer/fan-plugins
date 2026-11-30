/**
 * Export a compound argument (a root argument note and every note below it) as one FAN document
 * (`docs/implementation-plan.md` §4.2, ADR-0003).
 *
 * @remarks
 * The tree is walked depth-first: a note, then for each premise the notes that develop it, then
 * for each defeater the notes that counter it. The root keeps its labels; each child's labels are
 * prefixed with the qualified label of the premise or defeater it hangs off (`P2.P1`, then
 * `P2.P1.P1` one level down). A child's references (`believing {P2}`, `% addresses {D1}`) point at
 * its parent's qualified labels. Finding labels are global and stay as written. Bindings move to
 * one block at the top.
 */
import {
  isFindingLabelDefault,
  labelKey,
  normalizeTerm,
  parse,
  relabel,
  type ArgumentNode,
  type FanDocument,
  type LabelSite,
} from "fan-core";
import { argumentTree, type ArgumentTree } from "./arguments";
import type { ResearchIndex } from "./ResearchIndex";
import type { NoteId } from "./types";

/** The result of {@link exportArgument}. */
export type ExportResult =
  | {
      /** The export succeeded. */
      ok: true;
      /** The FAN document, ending in a newline. */
      text: string;
      /** Problems that didn't stop the export, such as a term bound two ways (Rule E). */
      warnings: string[];
    }
  | {
      /** The export stopped. */
      ok: false;
      /** Why, as a sentence for the author. */
      error: string;
    };

/** A binding kept for the top of the export. */
interface KeptBinding {
  /** Its value, to compare with later bindings of the same term. */
  value: string;
  /** The binding chunk as written. */
  source: string;
  /** The note it comes from. */
  note: NoteId;
}

/** A label as written, and the note it is in. */
interface LabelAt {
  /** The label. */
  label: string;
  /** The note. */
  note: NoteId;
}

/** One note being exported. */
interface Unit {
  /** The note. */
  note: NoteId;
  /** Its parsed FAN. */
  doc: FanDocument;
  /** Its labels' qualified names, by label key. */
  qualified: Map<string, string>;
  /** Its ancestors' units, nearest first. */
  ancestors: Unit[];
}

/**
 * Export the compound argument under an argument note.
 *
 * @param index - The research index.
 * @param rootId - The note at the top (usually a root argument).
 * @returns The FAN text and any warnings, or the reason the export stopped: the note has no
 *   argument, or two labels end up with the same qualified name.
 *
 * @example
 * ```ts
 * const result = exportArgument(index, "Arguments/C1.md");
 * if (result.ok) await navigator.clipboard.writeText(result.text);
 * ```
 */
export function exportArgument(index: ResearchIndex, rootId: NoteId): ExportResult {
  const title = (id: NoteId): string => index.title(id) ?? id;
  const tree = argumentTree(index, rootId);
  if (!tree) return { ok: false, error: `“${title(rootId)}” has no FAN argument to export.` };

  const units: Unit[] = [];
  const makeUnit = (note: NoteId, prefix: string, ancestors: Unit[]): Unit | undefined => {
    const doc = index.fanOf(note);
    if (!doc) return undefined;
    const qualified = new Map<string, string>();
    for (const chunk of doc.blocks.flatMap((b) => b.chunks)) {
      if (chunk.label === undefined || isFindingLabelDefault(chunk.label)) continue;
      qualified.set(labelKey(chunk.label), prefix ? `${prefix}.${chunk.label}` : chunk.label);
    }
    const unit: Unit = { note, doc, qualified, ancestors };
    units.push(unit);
    return unit;
  };
  const root = makeUnit(rootId, "", []);
  if (root) walk(tree, tree.root, root, makeUnit);

  const clash = findClash(units, title);
  if (clash) return { ok: false, error: clash };

  const warnings: string[] = [];
  const bindings = new Map<string, KeptBinding>();
  const sections: string[] = [];
  for (const unit of units) {
    const doc = parse(relabel(unit.doc, (label, site) => rename(unit, label, site)));
    for (const b of [...doc.leadingBindings, ...doc.arguments.flatMap((a) => a.bindings)]) {
      const first = bindings.get(b.term);
      if (!first) {
        bindings.set(b.term, {
          value: b.value,
          source: doc.text.slice(b.span.start, b.span.end).trim(),
          note: unit.note,
        });
      } else if (normalizeTerm(first.value) !== normalizeTerm(b.value)) {
        warnings.push(
          `<${b.term}> is bound to “${first.value}” in “${title(first.note)}” and to “${b.value}” in “${title(unit.note)}”; the export keeps the first.`,
        );
      }
    }
    sections.push(withoutBindingBlocks(doc));
  }

  const head =
    bindings.size === 0
      ? []
      : [`with these bindings\n${[...bindings.values()].map((b) => `    ${b.source}`).join("\n")}`];
  const text = `${[...head, ...sections].filter(Boolean).join("\n\n")}\n`;
  return { ok: true, text, warnings };
}

/**
 * Walk a node's premises and defeaters, creating a unit for each note that hangs off them.
 *
 * @param tree - The tree.
 * @param node - The node.
 * @param unit - The unit of the note the node is in.
 * @param makeUnit - Creates (and records) a unit for a note.
 */
function walk(
  tree: ArgumentTree,
  node: ArgumentNode,
  unit: Unit,
  makeUnit: (note: NoteId, prefix: string, ancestors: Unit[]) => Unit | undefined,
): void {
  const below = [
    ...node.premises.map((p) => ({ chunk: p.chunk, nodes: p.children })),
    ...node.defeaters.map((d) => ({ chunk: d.chunk, nodes: d.counters })),
  ];
  for (const { chunk, nodes } of below) {
    for (const child of nodes) {
      const note = tree.noteOf(child.argument);
      if (note === undefined || note === unit.note) {
        // A sub-argument in the same note: its text is already part of this note's section.
        walk(tree, child, unit, makeUnit);
        continue;
      }
      const label = chunk.label ?? "";
      const prefix = unit.qualified.get(labelKey(label)) ?? label;
      const childUnit = makeUnit(note, prefix, [unit, ...unit.ancestors]);
      if (childUnit) walk(tree, child, childUnit, makeUnit);
    }
  }
}

/**
 * The new name of a label in a unit's text.
 *
 * @param unit - The unit.
 * @param label - The label as written.
 * @param site - Where it appears.
 * @returns The qualified name; finding labels and unknown references are kept.
 */
function rename(unit: Unit, label: string, site: LabelSite): string {
  if (isFindingLabelDefault(label)) return label;
  const key = labelKey(label);
  if (site === "label") return unit.qualified.get(key) ?? label;
  // A reference looks in the note first, then up the parent chain. A conclusion reference
  // (`believing {P1}`) and `% addresses {D1}` name the parent's premise or defeater, so they look
  // up the chain first: the child may have its own, unrelated {P1}.
  const scopes = site === "ref" ? [unit, ...unit.ancestors] : [...unit.ancestors, unit];
  for (const scope of scopes) {
    const name = scope.qualified.get(key);
    if (name !== undefined) return name;
  }
  return label;
}

/**
 * Find two labels whose qualified names are the same.
 *
 * @param units - The exported notes.
 * @param title - Looks up a note's title.
 * @returns A sentence naming both labels, or undefined when there is no clash.
 */
function findClash(units: readonly Unit[], title: (id: NoteId) => string): string | undefined {
  const seen = new Map<string, LabelAt>();
  for (const unit of units) {
    for (const chunk of unit.doc.blocks.flatMap((b) => b.chunks)) {
      if (chunk.label === undefined) continue;
      const name = unit.qualified.get(labelKey(chunk.label));
      if (name === undefined) continue;
      const first = seen.get(labelKey(name));
      if (first && (first.note !== unit.note || first.label !== chunk.label)) {
        return `{${first.label}} in “${title(first.note)}” and {${chunk.label}} in “${title(unit.note)}” both become {${name}}; rename one of them.`;
      }
      seen.set(labelKey(name), { label: chunk.label, note: unit.note });
    }
  }
  return undefined;
}

/**
 * A document's text without its binding blocks, trimmed of blank lines at either end.
 *
 * @param doc - The parsed text.
 * @returns The text.
 */
function withoutBindingBlocks(doc: FanDocument): string {
  let text = doc.text;
  const blocks = doc.blocks.filter((b) => b.heading?.kind === "with");
  for (const block of [...blocks].reverse()) {
    const from = text.lastIndexOf("\n", block.span.start - 1) + 1;
    const end = text.indexOf("\n", block.span.end);
    text = text.slice(0, from) + (end < 0 ? "" : text.slice(end + 1));
  }
  return text.replace(/^\s*\n/, "").trimEnd();
}
