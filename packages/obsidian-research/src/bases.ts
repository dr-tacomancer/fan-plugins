/**
 * `.base` files for the flat research note types (ADR-0004, `docs/implementation-plan.md` §6 M3).
 *
 * @remarks
 * Bases can query only flat properties, so these views leave out `findings` and `evidence`,
 * which are nested lists read through the plugin. The "Create Bases files" command writes them
 * into the vault; the files then work without the plugin.
 */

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
};
