/**
 * Folder settings for new research notes (`docs/implementation-plan.md` §4.1).
 *
 * @remarks
 * A folder setting is a pattern that may contain `{{topic}}`. For a question, the user types the
 * topic; for a claim, it is the folder name of the question the claim serves. Folders are an
 * Obsidian concern, so this lives in the plugin, not in `research-core`.
 */

/**
 * Turn a folder pattern into a vault folder path.
 *
 * @param pattern - The setting, such as `{{topic}}/Claims/`.
 * @param topic - The topic; when missing or blank, the `{{topic}}` segment is dropped.
 * @returns A normalised path without leading or trailing slashes; `""` is the vault root.
 *
 * @example
 * ```ts
 * resolveFolder("{{topic}}/Claims/", "Sparse attention"); // "Sparse attention/Claims"
 * resolveFolder("{{topic}}/Claims/", undefined); // "Claims"
 * ```
 */
export function resolveFolder(pattern: string, topic: string | undefined): string {
  const t = topic?.trim().replace(/^\/+|\/+$/g, "") ?? "";
  return pattern
    .replaceAll("{{topic}}", t)
    .split("/")
    .filter((segment) => segment.trim() !== "")
    .join("/");
}

/**
 * The topic of a note filed by a folder pattern: the folder that stands where `{{topic}}` is.
 *
 * @remarks
 * Used for a claim made from a research question, so the claim joins the question's topic. A
 * question filed without a topic, or outside the pattern, has no topic.
 *
 * @param pattern - The folder setting the note was filed by, such as `Research Questions/{{topic}}/`.
 * @param path - The note's vault path.
 * @returns The topic, or undefined when the path doesn't match the pattern with a topic.
 *
 * @example
 * ```ts
 * topicFromPath("Research Questions/{{topic}}/", "Research Questions/Sparse attention/Q.md");
 * // "Sparse attention"
 * ```
 */
export function topicFromPath(pattern: string, path: string): string | undefined {
  const segments = pattern.split("/").filter((s) => s.trim() !== "");
  const at = segments.indexOf("{{topic}}");
  if (at < 0) return undefined;
  const folders = path.split("/").slice(0, -1);
  if (folders.length !== segments.length) return undefined;
  const matches = segments.every((s, i) => i === at || s === folders[i]);
  return matches ? folders[at] : undefined;
}

/**
 * A file's vault path from a resolved folder and a file name.
 *
 * @param folder - A folder from {@link resolveFolder}; `""` is the vault root.
 * @param fileName - The file name with extension.
 * @returns `folder/fileName`, or just `fileName` at the root.
 */
export function vaultPath(folder: string, fileName: string): string {
  return folder ? `${folder}/${fileName}` : fileName;
}
