/**
 * Plugin entry point: Obsidian loads the default export of the bundled `main.js`.
 *
 * @remarks
 * Registers FAN support in the editor (M2): the reading-view renderer for `fan` code blocks, the
 * CodeMirror highlighting and lint extension, and the FAN panel. Registers the research notes
 * (M3): settings, the research index and the note and evidence commands. Later milestones add
 * the research views here (`docs/implementation-plan.md` §5.1).
 */
import { debounce, editorInfoField, Plugin } from "obsidian";
import type { ResearchIndex } from "research-core";
import { registerResearchCommands } from "./commands";
import { renderFanBlock } from "./fan/codeBlock";
import { fanEditorExtension } from "./fan/editorExtension";
import { isArgumentNoteFile } from "./fan/noteType";
import { reloadResearchIndex, startResearchIndex } from "./index/researchIndex";
import { ResearchSettingTab, withDefaults, type ResearchSettings } from "./settings";
import { FAN_PANEL_VIEW, FanPanel } from "./views/sidebar/FanPanel";

/** The research plugin. Owns everything it registers, so Obsidian unloads it all on disable. */
export default class ResearchPlugin extends Plugin {
  /** The live settings; loaded in `onload`. */
  declare settings: ResearchSettings;
  /** The research index; empty until the workspace layout is ready. */
  index!: ResearchIndex;
  /** The weight scale the index was last built with, to rebuild only when it changes. */
  private indexedWeights = "";
  /** Re-read every note once typing in the weight-scale setting pauses. */
  private readonly reloadIndexSoon = debounce(
    () => reloadResearchIndex(this, this.index),
    500,
    true,
  );

  /**
   * Called by Obsidian when the plugin is enabled.
   *
   * @returns A promise that resolves once the plugin has loaded.
   */
  override async onload(): Promise<void> {
    this.settings = withDefaults(await this.loadData());
    this.indexedWeights = this.settings.weights.join("\n");
    this.index = startResearchIndex(this, () => this.settings.weights);
    this.addSettingTab(new ResearchSettingTab(this.app, this));
    registerResearchCommands(this, this);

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
   * Save the settings, and re-read every note when the weight scale changed.
   *
   * @returns A promise that resolves once the settings are saved.
   */
  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
    const weights = this.settings.weights.join("\n");
    if (weights !== this.indexedWeights) {
      this.indexedWeights = weights;
      this.reloadIndexSoon();
    }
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
