/**
 * Recognise argument notes (`type: argument`, `docs/implementation-plan.md` §4.1) from their
 * frontmatter.
 */
import type { App, TFile } from "obsidian";

/**
 * Whether parsed frontmatter marks a note as an argument note.
 *
 * @param frontmatter - Frontmatter as Obsidian parsed it (any shape, possibly missing).
 * @returns True when its `type` property is `argument`.
 */
export function isArgumentFrontmatter(frontmatter: unknown): boolean {
  return (
    typeof frontmatter === "object" &&
    frontmatter !== null &&
    (frontmatter as Record<string, unknown>)["type"] === "argument"
  );
}

/**
 * Whether a file is an argument note, by the frontmatter in Obsidian's metadata cache.
 *
 * @remarks
 * The cache updates shortly after an edit, so a just-typed `type` may not count yet; callers
 * that need to follow it listen to the cache's `changed` event.
 *
 * @param app - The Obsidian app.
 * @param file - The file; null or undefined counts as not an argument note.
 * @returns True when the cached frontmatter has `type: argument`.
 */
export function isArgumentNoteFile(app: App, file: TFile | null | undefined): boolean {
  return file ? isArgumentFrontmatter(app.metadataCache.getFileCache(file)?.frontmatter) : false;
}
