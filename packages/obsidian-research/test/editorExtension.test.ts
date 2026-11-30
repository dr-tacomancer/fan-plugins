/**
 * Tests for the CodeMirror 6 extension, driven through `EditorState` without a DOM.
 */
import type { EditorView } from "@codemirror/view";
import { EditorState } from "@codemirror/state";

/** The part of a mark decoration's spec these tests read. */
interface DecorationSpec {
  /** The CSS classes. */
  class?: string;
}
import { describe, expect, it } from "vitest";
import {
  fanCheckField,
  fanDecorations,
  fanEditorExtension,
  fanLintDiagnostics,
  recheckNote,
} from "../src/fan/editorExtension";
import type { NoteCheck } from "../src/fan/noteDiagnostics";

/** A note with prose, a fan block and a js block. */
const NOTE =
  "Intro <not a term> {not a label}\n\n```fan\nbelieving\n  Sam is <x> {C1}\nis justified by these premises\n  x holds {f-a-1}\nunless\n  D % why\nwith\n  <x> : y\n```\n\n```js\n// {P1}\n```\n";

/**
 * Create an editor state with the extension installed.
 *
 * @param doc - The note text.
 * @param isArgumentNote - What the host says about the note's type.
 * @returns The state.
 */
function stateOf(doc: string, isArgumentNote = false): EditorState {
  return EditorState.create({
    doc,
    extensions: fanEditorExtension({ isArgumentNote: () => isArgumentNote }),
  });
}

/**
 * The decorated ranges of a state as `class:text`.
 *
 * @param state - An editor state with the extension.
 * @returns One entry per decoration, in order.
 */
function decorated(state: EditorState): string[] {
  const out: string[] = [];
  fanDecorations(state.field(fanCheckField)).between(0, state.doc.length, (from, to, deco) => {
    out.push(`${String((deco.spec as DecorationSpec).class)}:${state.sliceDoc(from, to)}`);
  });
  return out;
}

describe("fanEditorExtension", () => {
  it("decorates only inside fan fences, with one class per token kind", () => {
    expect(decorated(stateOf(NOTE))).toEqual([
      "fan-kp fan-kp-believing:believing",
      "fan-term:<x>",
      "fan-label:{C1}",
      "fan-kp fan-kp-implicit-reasoning:is justified by these premises",
      "fan-finding-label:{f-a-1}",
      "fan-kp fan-kp-unless:unless",
      "fan-comment:% why",
      "fan-kp fan-kp-with:with",
      "fan-term:<x>",
    ]);
  });

  it("recomputes after an edit", () => {
    const state = stateOf(NOTE);
    const at = NOTE.indexOf("  D %");
    const next = state.update({ changes: { from: at, insert: "  New {D9}\n" } }).state;
    expect(decorated(next)).toContain("fan-label:{D9}");
  });

  it("lints with CodeMirror diagnostics, keeping the severity and offering the wrap fix", () => {
    const state = stateOf(NOTE);
    const [d] = fanLintDiagnostics(state.field(fanCheckField));
    expect(d).toMatchObject({ severity: "warning", source: "Rule 5 (FAN-5)" });
    expect(state.sliceDoc(d!.from, d!.to)).toBe("x");
    expect(d!.actions?.map((a) => a.name)).toEqual(["Wrap in < >"]);
  });

  it("applies the wrap fix as a transaction", () => {
    let state = stateOf(NOTE);
    const [d] = fanLintDiagnostics(state.field(fanCheckField));
    const view = {
      get state() {
        return state;
      },
      dispatch(spec: Parameters<EditorState["update"]>[0]) {
        state = state.update(spec).state;
      },
    } as unknown as EditorView;
    d!.actions![0]!.apply(view, d!.from, d!.to);
    expect(state.doc.toString()).toContain("  <x> holds {f-a-1}");
    expect(fanLintDiagnostics(state.field(fanCheckField))).toEqual([]);
  });

  it("asks the host whether the note is an argument note", () => {
    const one = "believing\n  A\nis justified by these premises\n  B\n";
    const doc = "```fan\n" + one + one + "```\n";
    const codes = (s: EditorState): string[] =>
      fanLintDiagnostics(s.field(fanCheckField)).map((d) => String(d.source));
    expect(codes(stateOf(doc, false))).toEqual([]);
    expect(codes(stateOf(doc, true))).toEqual(["One argument per note (FAN-atomic)"]);
  });

  it("checks again on a recheck effect, without a text change", () => {
    const one = "believing\n  A\nis justified by these premises\n  B\n";
    let isArgument = false;
    let state = EditorState.create({
      doc: "```fan\n" + one + one + "```\n",
      extensions: fanEditorExtension({ isArgumentNote: () => isArgument }),
    });
    expect(state.field(fanCheckField).diagnostics).toEqual([]);
    isArgument = true;
    state = state.update({}).state;
    expect(state.field(fanCheckField).diagnostics).toEqual([]);
    state = state.update({ effects: recheckNote.of(null) }).state;
    expect(state.field(fanCheckField).diagnostics.map((d) => d.code)).toEqual(["FAN-atomic"]);
  });

  it("passes hint severity through", () => {
    const [d] = fanLintDiagnostics({
      blocks: [],
      argumentCount: 0,
      diagnostics: [
        { code: "FAN-5", severity: "hint", message: "m", from: 0, to: 1, line: 1, rule: "Rule 5" },
      ],
    });
    expect(d?.severity).toBe("hint");
  });
});

describe("fanLintDiagnostics: other fixes", () => {
  it("offers a labelled fix that replaces the diagnostic's range", () => {
    let state = EditorState.create({ doc: "abc def" });
    const [d] = fanLintDiagnostics({
      blocks: [],
      argumentCount: 0,
      diagnostics: [
        {
          code: "FAN-link",
          severity: "hint",
          message: "m",
          from: 4,
          to: 7,
          line: 1,
          rule: "Note links",
          fix: { from: 4, to: 7, insert: "xyz" },
          fixLabel: "Sync conclusion to claim title",
        },
      ],
    });
    expect(d!.actions?.map((a) => a.name)).toEqual(["Sync conclusion to claim title"]);
    const view = {
      get state() {
        return state;
      },
      dispatch(spec: Parameters<EditorState["update"]>[0]) {
        state = state.update(spec).state;
      },
    } as unknown as EditorView;
    d!.actions![0]!.apply(view, d!.from, d!.to);
    expect(state.doc.toString()).toBe("abc xyz");
  });
});

describe("fanLintDiagnostics: create sub-argument", () => {
  const check: NoteCheck = {
    blocks: [],
    argumentCount: 0,
    diagnostics: [
      {
        code: "FAN-link",
        severity: "hint",
        message: "Premise {P2} has no sub-argument or finding.",
        from: 4,
        to: 7,
        line: 1,
        rule: "Note links",
        develop: { label: "Create sub-argument for {P2}", premise: "P2" },
      },
    ],
  };

  it("offers an action that asks the host to develop the premise, leaving the text alone", () => {
    let state = EditorState.create({ doc: "abc def" });
    const calls: [EditorState, string][] = [];
    const [d] = fanLintDiagnostics(check, (s, premise) => calls.push([s, premise]));
    expect(d!.actions?.map((a) => a.name)).toEqual(["Create sub-argument for {P2}"]);
    const view = {
      get state() {
        return state;
      },
      dispatch(spec: Parameters<EditorState["update"]>[0]) {
        state = state.update(spec).state;
      },
    } as unknown as EditorView;
    d!.actions![0]!.apply(view, d!.from, d!.to);
    expect(calls).toEqual([[state, "P2"]]);
    expect(state.doc.toString()).toBe("abc def");
  });

  it("shows the hint without an action when the host can't develop premises", () => {
    const [d] = fanLintDiagnostics(check);
    expect(d?.message).toContain("{P2}");
    expect(d?.actions).toBeUndefined();
  });
});
