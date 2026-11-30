/**
 * Wire Obsidian's metadata cache and vault events into `research-core`'s `ResearchIndex`
 * (`docs/implementation-plan.md` §5.1).
 */
import { TFile, type Plugin } from "obsidian";
import { ResearchIndex } from "research-core";
import { noteInput, resolveLink } from "../model/metadataSource";

/**
 * Create the research index for a plugin and keep it in step with the vault.
 *
 * @remarks
 * The first build waits for `onLayoutReady`, so startup stays fast; until then the index is
 * empty. Edits arrive through `metadataCache` `changed`, and deletions and renames through the
 * vault. Everything registered is removed when the plugin unloads.
 *
 * @param plugin - The plugin that owns the index and its event registrations.
 * @param weights - Returns the current weight scale, read each time a note is parsed.
 * @returns The index, empty until the layout is ready.
 */
export function startResearchIndex(
  plugin: Plugin,
  weights: () => readonly string[],
): ResearchIndex {
  const { app } = plugin;
  const index = new ResearchIndex({
    resolve: (link, from) => resolveLink(app, link, from),
    get weights() {
      return weights();
    },
  });
  plugin.register(() => index.dispose());
  app.workspace.onLayoutReady(() => {
    reloadResearchIndex(plugin, index);
    plugin.registerEvent(
      app.metadataCache.on("changed", (file) => index.upsert(noteInput(app, file))),
    );
    plugin.registerEvent(
      app.vault.on("delete", (file) => {
        if (isMarkdown(file)) index.remove(file.path);
      }),
    );
    plugin.registerEvent(
      app.vault.on("rename", (file, oldPath) => {
        if (isMarkdown(file)) index.rename(oldPath, noteInput(app, file));
      }),
    );
  });
  return index;
}

/**
 * Rebuild the index from every Markdown file, for the first build and after settings change.
 *
 * @param plugin - The plugin.
 * @param index - The index to rebuild.
 */
export function reloadResearchIndex(plugin: Plugin, index: ResearchIndex): void {
  const { app } = plugin;
  index.load(app.vault.getMarkdownFiles().map((file) => noteInput(app, file)));
}

/**
 * Whether a vault item is a Markdown file.
 *
 * @param file - A file or folder.
 * @returns True for `.md` files.
 */
function isMarkdown(file: unknown): file is TFile {
  return file instanceof TFile && file.extension === "md";
}
