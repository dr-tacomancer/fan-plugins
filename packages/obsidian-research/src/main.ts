/**
 * Plugin entry point: Obsidian loads the default export of the bundled `main.js`.
 *
 * @remarks
 * Registers FAN support in the editor (M2): the reading-view renderer for `fan` code blocks, the
 * CodeMirror highlighting and lint extension, and the FAN panel. Later milestones add the
 * indexes and the research views here (`docs/implementation-plan.md` §5.1).
 */
import { editorInfoField, Plugin } from "obsidian";
import { renderFanBlock } from "./fan/codeBlock";
import { fanEditorExtension } from "./fan/editorExtension";
import { isArgumentNoteFile } from "./fan/noteType";
import { FAN_PANEL_VIEW, FanPanel } from "./views/sidebar/FanPanel";

/** The research plugin. Owns everything it registers, so Obsidian unloads it all on disable. */
export default class ResearchPlugin extends Plugin {
  /**
   * Called by Obsidian when the plugin is enabled.
   *
   * @returns A promise that resolves once the plugin has loaded.
   */
  override async onload(): Promise<void> {
    // Read the note type from the metadata cache, as the editor and the FAN panel do: the
    // post-processor context's `frontmatter` was not filled in for code blocks in testing.
    this.registerMarkdownCodeBlockProcessor("fan", (source, el, ctx) =>
      renderFanBlock(source, el, {
        isArgumentNote: isArgumentNoteFile(this.app, this.app.vault.getFileByPath(ctx.sourcePath)),
      }),
    );
    this.registerEditorExtension(
      fanEditorExtension({
        isArgumentNote: (state) =>
          isArgumentNoteFile(this.app, state.field(editorInfoField, false)?.file),
        // The cache learns about a new `type` only after the edit, so check the editor again
        // once it has.
        watchNoteType: (view, recheck) => {
          const ref = this.app.metadataCache.on("changed", (file) => {
            if (view.state.field(editorInfoField, false)?.file === file) recheck();
          });
          return () => this.app.metadataCache.offref(ref);
        },
      }),
    );
    this.registerView(FAN_PANEL_VIEW, (leaf) => new FanPanel(leaf));
    this.addCommand({
      id: "open-fan-panel",
      name: "Open FAN panel",
      callback: () => void this.openFanPanel(),
    });
  }

  /**
   * Show the FAN panel in the right sidebar, opening it there if it isn't open yet.
   *
   * @returns A promise that resolves once the panel is revealed.
   */
  async openFanPanel(): Promise<void> {
    const { workspace } = this.app;
    let leaf = workspace.getLeavesOfType(FAN_PANEL_VIEW)[0] ?? null;
    if (!leaf) {
      leaf = workspace.getRightLeaf(false);
      await leaf?.setViewState({ type: FAN_PANEL_VIEW, active: true });
    }
    if (leaf) await workspace.revealLeaf(leaf);
  }
}
