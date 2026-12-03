/**
 * `.base` files for the flat research note types (ADR-0004, `docs/implementation-plan.md` §6 M3)
 * and for the Bases view of the evidence matrix (ADR-0006).
 *
 * @remarks
 * Bases can query only flat properties, so these views leave out `findings` and `evidence`,
 * which are nested lists read through the plugin. The "Create Bases files" command writes them
 * into the vault; the table views then work without the plugin, while the evidence matrix view
 * needs it.
 */

/** The Bases view type of the evidence matrix. */
export const BASES_MATRIX_VIEW = "fan-research-bases-matrix";

/** The view option holding the research question picked for the evidence matrix view. */
export const QUESTION_OPTION = "question";

/** The view option holding the formula that names the note the Base is embedded in. */
export const HOST_NOTE_OPTION = "hostNote";

/** The formula {@link HOST_NOTE_OPTION} holds unless the user changes it. */
export const HOST_NOTE_FORMULA = "this.file.path";

/**
 * Build a `.base` file with one table view of the notes of one type.
 *
 * @param type - The `type` property value to filter on.
 * @param name - The view's name.
 * @param columns - Note properties to show after the file name, in order.
 * @returns The file's YAML text.
 */
function tableBase(type: string, name: string, columns: readonly string[]): string {
  const order = ["file.name", ...columns.map((c) => `note.${c}`)];
  return [
    "filters:",
    "  and:",
    `    - 'note.type == "${type}"'`,
    "views:",
    "  - type: table",
    `    name: ${name}`,
    "    order:",
    ...order.map((o) => `      - ${o}`),
    "",
  ].join("\n");
}

/**
 * The evidence matrix `.base` file: every source note, with no sort or grouping, so the view
 * starts in the matrix tab's order.
 */
const EVIDENCE_MATRIX_BASE = [
  "filters:",
  "  and:",
  `    - 'note.type == "source"'`,
  "views:",
  `  - type: ${BASES_MATRIX_VIEW}`,
  "    name: Evidence matrix",
  // Obsidian shows an option's default without applying it, so the formula must be stored.
  `    ${HOST_NOTE_OPTION}: ${HOST_NOTE_FORMULA}`,
  "",
].join("\n");

/** The `.base` files the plugin offers, by file name. */
export const BASE_FILES: Readonly<Record<string, string>> = {
  "Research questions.base": tableBase("research-question", "Research questions", ["status"]),
  "Claims.base": tableBase("claim", "Claims", ["assessment", "questions"]),
  "Sources.base": tableBase("source", "Sources", [
    "citekey",
    "source-type",
    "authors",
    "year",
    "doi",
    "quality",
  ]),
  "Evidence matrix.base": EVIDENCE_MATRIX_BASE,
};
