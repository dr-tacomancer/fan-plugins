/**
 * Text helpers for the research commands: the target of a link value, finding text taken from
 * an editor line, and checks on new note names. No `obsidian` import, so it is unit-tested.
 */

/**
 * The link target inside a property value written as a wikilink.
 *
 * @param value - A property value such as `[[Claims/Claim|alias]]`, or a bare note name.
 * @returns The target without brackets or alias (`Claims/Claim`), or null when empty.
 */
export function wikilinkTarget(value: string): string | null {
  const trimmed = value.trim();
  const m = /^\[\[([^\]|]*)(?:\|[^\]]*)?\]\]$/.exec(trimmed);
  const target = (m ? m[1]! : trimmed).trim();
  return target === "" ? null : target;
}

/**
 * The text of an editor line without Markdown list, task, quote or heading markers, used as a
 * new finding's text.
 *
 * @param line - The line.
 * @returns The trimmed text; empty for a blank line.
 */
export function findingTextFromLine(line: string): string {
  return line
    .trim()
    .replace(/^(?:>\s*)+/, "")
    .replace(/^#{1,6}\s+/, "")
    .replace(/^(?:[-*+]|\d+[.)])\s+/, "")
    .replace(/^\[.\]\s+/, "")
    .trim();
}

/** Characters a note name can't contain: illegal in file names, or special in wikilinks. */
const FORBIDDEN = /[\\/:*?"<>|#^[\]]/;

/**
 * Why a name can't be used for a new note, if it can't.
 *
 * @param name - The proposed note name, without folder or extension.
 * @returns A sentence for a notice, or null when the name is fine.
 */
export function fileNameProblem(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed === "") return "Enter a name.";
  if (trimmed.startsWith(".")) return "A name can't start with a dot.";
  if (FORBIDDEN.test(trimmed)) {
    return "A name can't contain any of \\ / : * ? \" < > | # ^ [ ].";
  }
  return null;
}
