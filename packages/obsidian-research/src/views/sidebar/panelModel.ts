/**
 * The data the FAN panel's Svelte component shows. Kept free of `obsidian` so the component
 * depends on plain data only.
 */
import { hasErrors, summarize, type Severity } from "fan-core";
import type { NoteCheck } from "../../fan/noteDiagnostics";

/** One diagnostic row in the panel. */
export interface PanelItem {
  /** How serious it is, which picks the row's icon. */
  severity: Severity;
  /** The 1-based line in the note. */
  line: number;
  /** A short rule name, such as "Rule 5". */
  rule: string;
  /** The explanation. */
  message: string;
  /** True when the row offers the "wrap in angle brackets" fix. */
  canFix: boolean;
}

/** Everything the panel shows. */
export interface PanelModel {
  /** The note's name, or empty when no note is open. */
  title: string;
  /** The validation summary line, or empty when there is nothing to check. */
  summary: string;
  /** True when the note's FAN has no errors (warnings and hints allowed). */
  valid: boolean;
  /** One row per diagnostic, in note order. */
  items: PanelItem[];
  /** A message shown instead of the rows when there is nothing to check; undefined otherwise. */
  empty?: string;
}

/** The model shown before any note is open. */
export const NO_NOTE: PanelModel = {
  title: "",
  summary: "",
  valid: true,
  items: [],
  empty: "Open a note to check its FAN.",
};

/**
 * Build the panel model for a note.
 *
 * @param title - The note's name.
 * @param noteCheck - The note's check from `checkNote`.
 * @returns The model.
 */
export function panelModel(title: string, noteCheck: NoteCheck): PanelModel {
  if (noteCheck.blocks.length === 0) {
    return { title, summary: "", valid: true, items: [], empty: "This note has no fan blocks." };
  }
  return {
    title,
    summary: summarize(noteCheck.diagnostics, noteCheck.argumentCount),
    valid: !hasErrors(noteCheck.diagnostics),
    items: noteCheck.diagnostics.map((d) => ({
      severity: d.severity,
      line: d.line,
      rule: d.rule,
      message: d.message,
      canFix: d.fix !== undefined,
    })),
  };
}
