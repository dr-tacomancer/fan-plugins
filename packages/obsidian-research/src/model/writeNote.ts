/**
 * Create research notes from templates (`docs/implementation-plan.md` §4.1).
 */
import { normalizePath, Notice, type App, type TFile } from "obsidian";
import { fillPlaceholders, isoDate, type NoteKind } from "research-core";
import type { ResearchSettings } from "../settings";
import { vaultPath } from "./folders";
import { BUILT_IN_TEMPLATES } from "./templates";

/**
 * The template text for a note type: the configured template file, or the built-in one.
 *
 * @remarks
 * Shows a notice and falls back to the built-in template when the configured file is missing.
 *
 * @param app - The Obsidian app.
 * @param settings - The plugin settings.
 * @param kind - The note type.
 * @returns The template text.
 */
export async function loadTemplate(
  app: App,
  settings: ResearchSettings,
  kind: NoteKind,
): Promise<string> {
  const path = settings.templates[kind];
  if (!path) return BUILT_IN_TEMPLATES[kind];
  const file =
    app.vault.getFileByPath(normalizePath(path)) ??
    app.vault.getFileByPath(normalizePath(`${path}.md`));
  if (!file) {
    new Notice(`Template "${path}" not found; using the built-in template.`);
    return BUILT_IN_TEMPLATES[kind];
  }
  return app.vault.cachedRead(file);
}

/**
 * Create a note from its type's template and open it.
 *
 * @param app - The Obsidian app.
 * @param settings - The plugin settings.
 * @param kind - The note type.
 * @param folder - The vault folder; created when missing. Empty is the vault root.
 * @param name - The note name, already checked with `fileNameProblem`.
 * @param values - Extra placeholder values (`title` and `date` are filled in here).
 * @returns The new file.
 * @throws Error If a note with that name already exists in the folder.
 */
export async function createNote(
  app: App,
  settings: ResearchSettings,
  kind: NoteKind,
  folder: string,
  name: string,
  values: Record<string, string> = {},
): Promise<TFile> {
  const path = normalizePath(vaultPath(folder, `${name}.md`));
  if (app.vault.getAbstractFileByPath(path)) throw new Error(`${path} already exists.`);
  await ensureFolder(app, folder);
  const template = await loadTemplate(app, settings, kind);
  const text = fillPlaceholders(template, { ...values, title: name, date: isoDate(new Date()) });
  const file = await app.vault.create(path, text);
  await app.workspace.getLeaf(false).openFile(file);
  return file;
}

/**
 * Create a folder and its missing parents.
 *
 * @param app - The Obsidian app.
 * @param folder - A vault folder path; empty does nothing.
 */
export async function ensureFolder(app: App, folder: string): Promise<void> {
  let path = "";
  for (const segment of normalizePath(folder).split("/")) {
    if (segment === "" || segment === "/") continue;
    path = path ? `${path}/${segment}` : segment;
    if (!app.vault.getFolderByPath(path)) await app.vault.createFolder(path);
  }
}
