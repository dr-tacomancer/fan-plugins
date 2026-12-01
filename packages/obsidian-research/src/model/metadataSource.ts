/**
 * Obsidian's side of the `research-core` seams (`docs/implementation-plan.md` §4.5): note
 * properties from the metadata cache, note ids as vault paths, and wikilink resolution.
 *
 * @remarks
 * Properties come from `metadataCache`. The only note text the index gets is an argument note's
 * first `fan` block, which callers pass in when they have the text.
 */
import { parseLinktext, type App, type TFile } from "obsidian";
import type { NoteId, NoteInput, SameClaim } from "research-core";
import { firstFanText } from "../fan/fences";
import { isArgumentFrontmatter } from "../fan/noteType";
import { wikilinkTarget } from "./text";

/**
 * A file as `research-core` sees it.
 *
 * @param app - The Obsidian app.
 * @param file - A Markdown file.
 * @param markdown - The note's text, when the caller has it; its first `fan` block is passed on.
 * @returns Its path as id, its basename, its cached frontmatter (undefined if none), its
 *   modification time and its first `fan` block.
 */
export function noteInput(app: App, file: TFile, markdown?: string): NoteInput {
  const input: NoteInput = {
    id: file.path,
    basename: file.basename,
    properties: app.metadataCache.getFileCache(file)?.frontmatter,
    modified: file.stat.mtime,
  };
  const fan = markdown === undefined ? undefined : firstFanText(markdown);
  if (fan !== undefined) input.fan = fan;
  return input;
}

/**
 * A file as `research-core` sees it, reading the note's text when it is an argument note.
 *
 * @param app - The Obsidian app.
 * @param file - A Markdown file.
 * @returns The note input; reads the file (from Obsidian's cache) only for argument notes.
 */
export async function readNoteInput(app: App, file: TFile): Promise<NoteInput> {
  const isArgument = isArgumentFrontmatter(app.metadataCache.getFileCache(file)?.frontmatter);
  return noteInput(app, file, isArgument ? await app.vault.cachedRead(file) : undefined);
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

/**
 * Whether an existing `claim` value links to a claim note, resolved from the source note.
 *
 * @param app - The Obsidian app.
 * @param sourcePath - The source note the link is written in.
 * @param claimPath - The claim note.
 * @returns A {@link SameClaim} callback for the evidence edits.
 */
export function linksToClaim(app: App, sourcePath: string, claimPath: string): SameClaim {
  return (existing) =>
    typeof existing === "string" && resolveLink(app, existing, sourcePath) === claimPath;
}
