/**
 * Obsidian's side of the `research-core` seams (`docs/implementation-plan.md` §4.5): note
 * properties from the metadata cache, note ids as vault paths, and wikilink resolution.
 *
 * @remarks
 * Reads frontmatter from `metadataCache` only, never note bodies.
 */
import { parseLinktext, type App, type TFile } from "obsidian";
import type { NoteId, NoteInput } from "research-core";
import { wikilinkTarget } from "./text";

/**
 * A file as `research-core` sees it.
 *
 * @param app - The Obsidian app.
 * @param file - A Markdown file.
 * @returns Its path as id, its basename, its cached frontmatter (undefined if none) and its
 *   modification time.
 */
export function noteInput(app: App, file: TFile): NoteInput {
  return {
    id: file.path,
    basename: file.basename,
    properties: app.metadataCache.getFileCache(file)?.frontmatter,
    modified: file.stat.mtime,
  };
}

/**
 * Which note a link value points to, the way Obsidian resolves a wikilink.
 *
 * @param app - The Obsidian app.
 * @param link - A property value such as `[[Claim|alias]]` or `Claim`.
 * @param from - The path of the note holding the link.
 * @returns The target's path, or null when it doesn't resolve.
 */
export function resolveLink(app: App, link: string, from: NoteId): NoteId | null {
  const target = wikilinkTarget(link);
  if (target === null) return null;
  return app.metadataCache.getFirstLinkpathDest(parseLinktext(target).path, from)?.path ?? null;
}

/**
 * A wikilink to a note, as short as Obsidian allows from where it is written.
 *
 * @param app - The Obsidian app.
 * @param file - The note to link to.
 * @param from - The path of the note the link is written in.
 * @returns For example `[[Sparse attention is unsuitable]]`.
 */
export function wikilinkTo(app: App, file: TFile, from: NoteId): string {
  return `[[${app.metadataCache.fileToLinktext(file, from, true)}]]`;
}
