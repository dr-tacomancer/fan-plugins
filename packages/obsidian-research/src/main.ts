/**
 * Plugin entry point: Obsidian loads the default export of the bundled `main.js`.
 *
 * @remarks
 * Registers FAN support in the editor (M2): the reading-view renderer for `fan` code blocks, the
 * CodeMirror highlighting and lint extension, and the FAN panel. Registers the research notes
 * (M3): settings, the research index and the note and evidence commands. Registers the research
 * dashboard and the tracker panel with their commands and ribbon icon (M4). Later milestones add
 * the argument views here (`docs/implementation-plan.md` §5.1).
 */
import { debounce, editorInfoField, Plugin } from "obsidian";
import type { NoteId, ResearchIndex } from "research-core";
import { registerResearchCommands } from "./commands";
import { renderFanBlock } from "./fan/codeBlock";
import { fanEditorExtension } from "./fan/editorExtension";
import { isArgumentNoteFile } from "./fan/noteType";
import { reloadResearchIndex, startResearchIndex } from "./index/researchIndex";
import { QuestionSuggestModal } from "./modals/QuestionSuggestModal";
import { ResearchSettingTab, withDefaults, type ResearchSettings } from "./settings";
import type { ResearchHost } from "./views/actions";
import { DASHBOARD_VIEW, DashboardView } from "./views/DashboardView";
import { FAN_PANEL_VIEW, FanPanel } from "./views/sidebar/FanPanel";
import { TRACKER_VIEW, TrackerPanel } from "./views/sidebar/TrackerPanel";

/** The research plugin. Owns everything it registers, so Obsidian unloads it all on disable. */
export default class ResearchPlugin extends Plugin implements ResearchHost {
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

    this.registerView(DASHBOARD_VIEW, (leaf) => new DashboardView(leaf, this));
    this.registerView(TRACKER_VIEW, (leaf) => new TrackerPanel(leaf, this));
    this.addCommand({
      id: "open-research-dashboard",
      name: "Open research dashboard",
      callback: () => this.pickDashboard(),
    });
    this.addCommand({
      id: "open-research-tracker",
      name: "Open research tracker",
      callback: () => void this.openTracker(),
    });
    this.addRibbonIcon("layout-dashboard", "Open research dashboard", () => this.pickDashboard());
    // Place the tracker in the right sidebar once; afterwards the saved layout keeps it where
    // the user put it, and a user who closed it isn't overruled at the next start.
    this.app.workspace.onLayoutReady(() => {
      if (this.settings.trackerPlaced) return;
      this.settings.trackerPlaced = true;
      void this.saveSettings();
      if (this.app.workspace.getLeavesOfType(TRACKER_VIEW).length === 0) {
        void this.app.workspace.getRightLeaf(false)?.setViewState({ type: TRACKER_VIEW });
      }
    });
  }

  /**
   * Save the settings, re-read every note when the weight scale changed, and refresh open
   * dashboards (the research-direction thresholds may have changed).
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
    // The direction thresholds may have changed; an index reload refreshes the views anyway.
    for (const leaf of this.app.workspace.getLeavesOfType(DASHBOARD_VIEW)) {
      if (leaf.view instanceof DashboardView) leaf.view.refresh();
    }
  }

  /**
   * Open the dashboard of the active note when it is a research question; otherwise ask which
   * question to open.
   */
  pickDashboard(): void {
    const active = this.app.workspace.getActiveFile();
    if (active && this.index.note(active.path)?.kind === "research-question") {
      void this.openDashboard(active.path);
      return;
    }
    new QuestionSuggestModal(this.app, this.index, (id) => void this.openDashboard(id)).open();
  }

  /**
   * Reveal the dashboard tab of a question, opening a new tab when none shows it.
   *
   * @param questionId - The question's vault path.
   * @returns A promise that resolves once the tab is shown.
   */
  async openDashboard(questionId: NoteId): Promise<void> {
    const { workspace } = this.app;
    const existing = workspace
      .getLeavesOfType(DASHBOARD_VIEW)
      .find((l) => l.view instanceof DashboardView && l.view.questionId() === questionId);
    const leaf = existing ?? workspace.getLeaf("tab");
    if (!existing) {
      await leaf.setViewState({
        type: DASHBOARD_VIEW,
        active: true,
        state: { question: questionId },
      });
    }
    await workspace.revealLeaf(leaf);
  }

  /**
   * Show the research tracker in the right sidebar, opening it there if needed.
   *
   * @returns A promise that resolves once the panel is shown.
   */
  async openTracker(): Promise<void> {
    const { workspace } = this.app;
    let leaf = workspace.getLeavesOfType(TRACKER_VIEW)[0] ?? null;
    if (!leaf) {
      leaf = workspace.getRightLeaf(false);
      await leaf?.setViewState({ type: TRACKER_VIEW, active: true });
    }
    if (leaf) await workspace.revealLeaf(leaf);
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
