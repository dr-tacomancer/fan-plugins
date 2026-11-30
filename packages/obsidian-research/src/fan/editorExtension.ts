/**
 * CodeMirror 6 support for `fan` code blocks in Live Preview and source mode: highlighting
 * decorations and lint diagnostics with quick fixes (`docs/implementation-plan.md` §5.3).
 *
 * @remarks
 * Free of `obsidian` imports so it runs under Vitest. Whether a note is an argument note comes
 * from the host through {@link FanEditorOptions}; `main.ts` answers it from the metadata cache,
 * and tells the editor to check again when that cache changes.
 */
import { linter, type Diagnostic as LintDiagnostic } from "@codemirror/lint";
import {
  Facet,
  RangeSetBuilder,
  StateEffect,
  StateField,
  type EditorState,
  type Extension,
} from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, type DecorationSet } from "@codemirror/view";
import { tokens } from "fan-core";
import { checkNote, type NoteCheck, type NoteResearch } from "./noteDiagnostics";
import { tokenClasses } from "./tokenClasses";

/** What the extension needs to know from the host. */
export interface FanEditorOptions {
  /** True when the note in this editor has `type: argument`. */
  isArgumentNote: (state: EditorState) => boolean;
  /**
   * What the research index knows about the note in this editor: its inherited scope and the
   * index's checks. Optional; without it, only `fan-core`'s checks run.
   */
  research?: (state: EditorState) => NoteResearch | undefined;
  /**
   * Call `recheck` whenever the answer of `isArgumentNote` or `research` for this editor may have
   * changed, and return a function that stops doing so. Optional: without it, the editor checks again only
   * when its text changes.
   */
  watchNoteType?: (view: EditorView, recheck: () => void) => () => void;
  /**
   * Start creating a sub-argument for a premise of the note in this editor (the
   * `Create sub-argument for {P2}` quick fix). Optional: without it, bare-premise hints have no action.
   */
  developPremise?: DevelopPremise;
}

/**
 * Asks the host to create a sub-argument for a premise of the note an editor holds.
 *
 * @param state - The editor's state, which tells the host which note it is.
 * @param premise - The premise's label, as written.
 */
export type DevelopPremise = (state: EditorState, premise: string) => void;

/**
 * Tells the editor to check its note again although the text is unchanged, for example after
 * the note's `type` property changed in the metadata cache.
 */
export const recheckNote = StateEffect.define<null>();

/** The host's options; the last one provided wins. */
const optionsFacet = Facet.define<FanEditorOptions, FanEditorOptions>({
  combine: (values) => values.at(-1) ?? { isArgumentNote: () => false },
});

/**
 * Check the note held by a state.
 *
 * @param state - The editor state.
 * @returns The note check for its current text.
 */
function check(state: EditorState): NoteCheck {
  const { isArgumentNote, research } = state.facet(optionsFacet);
  const context = research?.(state);
  return checkNote(state.doc.toString(), {
    isArgumentNote: isArgumentNote(state),
    ...(context ? { research: context } : {}),
  });
}

/**
 * The parsed `fan` blocks and diagnostics of the note, recomputed when the text changes.
 *
 * @remarks
 * Both decorations and lint read this field, so each edit parses the note once. A
 * {@link recheckNote} effect also triggers a check. The whole note
 * is parsed again on each change; argument notes are small, and lint runs after CodeMirror's
 * default debounce.
 */
export const fanCheckField = StateField.define<NoteCheck>({
  create: check,
  update: (value, tr) =>
    tr.docChanged || tr.effects.some((e) => e.is(recheckNote)) ? check(tr.state) : value,
});

/**
 * Highlighting decorations for every `fan` block of a note.
 *
 * @param noteCheck - The note's check, from {@link fanCheckField}.
 * @returns Mark decorations in note offsets, one per token.
 */
export function fanDecorations(noteCheck: NoteCheck): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  for (const { fence, doc } of noteCheck.blocks) {
    for (const token of tokens(doc)) {
      if (token.to <= token.from) continue;
      builder.add(
        fence.from + token.from,
        fence.from + token.to,
        Decoration.mark({ class: tokenClasses(token.kind, token.keyphrase).join(" ") }),
      );
    }
  }
  return builder.finish();
}

/**
 * Turn a note check into CodeMirror lint diagnostics.
 *
 * @param noteCheck - The note's check, from {@link fanCheckField}.
 * @param developPremise - Runs a "Create sub-argument" fix; without it, those fixes get no action.
 * @returns One lint diagnostic per FAN diagnostic, with its quick fix (such as `Wrap in < >` or
 *   `Create sub-argument for {P2}`) as an action where there is one.
 */
export function fanLintDiagnostics(
  noteCheck: NoteCheck,
  developPremise?: DevelopPremise,
): LintDiagnostic[] {
  return noteCheck.diagnostics.map((d) => {
    const out: LintDiagnostic = {
      from: d.from,
      to: d.to,
      severity: d.severity,
      message: d.message,
      source: `${d.rule} (${d.code})`,
    };
    const fix = d.fix;
    const develop = d.develop;
    // Only FAN-5 carries the wrap fix; it keeps whatever the author typed inside the range since
    // the lint ran, where other fixes replace the range outright.
    if (develop && developPremise) {
      out.actions = [
        {
          name: develop.label,
          // Creates a note rather than editing this one, so the range is not used.
          apply: (view) => developPremise(view.state, develop.premise),
        },
      ];
    } else if (fix && d.code !== "FAN-5") {
      out.actions = [
        {
          name: d.fixLabel ?? "Fix",
          // The fix covers the diagnostic's range; use the positions CodeMirror passes in, which
          // are mapped through any edits made since the lint ran.
          apply: (view, from, to) => view.dispatch({ changes: { from, to, insert: fix.insert } }),
        },
      ];
    } else if (fix) {
      out.actions = [
        {
          name: "Wrap in < >",
          // Use the positions CodeMirror passes in, not the fix's: they are mapped through any
          // edits made since the lint ran. The fix always covers exactly the diagnostic's range.
          apply: (view, from, to) => {
            view.dispatch({
              changes: [
                { from, insert: "<" },
                { from: to, insert: ">" },
              ],
            });
          },
        },
      ];
    }
    return out;
  });
}

/**
 * The editor extension: the note check, its highlighting and its lint.
 *
 * @param options - What the host knows about the note.
 * @returns An extension for `Plugin.registerEditorExtension`.
 *
 * @example
 * ```ts
 * this.registerEditorExtension(fanEditorExtension({ isArgumentNote: (state) => false }));
 * ```
 */
export function fanEditorExtension(options: FanEditorOptions): Extension {
  const { watchNoteType, developPremise } = options;
  return [
    optionsFacet.of(options),
    fanCheckField,
    ...(watchNoteType
      ? [
          ViewPlugin.define((view) => ({
            destroy: watchNoteType(view, () => view.dispatch({ effects: recheckNote.of(null) })),
          })),
        ]
      : []),
    EditorView.decorations.from(fanCheckField, fanDecorations),
    linter((view) => fanLintDiagnostics(view.state.field(fanCheckField), developPremise), {
      needsRefresh: (update) =>
        update.transactions.some((tr) => tr.effects.some((e) => e.is(recheckNote))),
    }),
  ];
}
