/**
 * Plugin entry point: Obsidian loads the default export of the bundled `main.js`.
 *
 * @remarks
 * Registers FAN support in the editor (M2): the reading-view renderer for `fan` code blocks, the
 * CodeMirror highlighting and lint extension, and the FAN panel. Registers the research notes
 * (M3): settings, the research index and the note and evidence commands. Registers the research
 * dashboard and the tracker panel with their commands and ribbon icon (M4). Registers the
 * argument builder commands, the argument tree view and the review panel, and gives the editor,
 * the reading view and the FAN panel what the index knows about argument notes (M5). Registers
 * the evidence matrix view and its command (M6),
 * and its read-only Bases view (ADR-0006) (`docs/implementation-plan.md` §5.1).
 */
import { debounce, editorInfoField, Plugin, type WorkspaceLeaf } from "obsidian";
import { questionsForNote, type NoteId, type ResearchIndex } from "research-core";
import { developPremise, registerArgumentCommands } from "./argumentCommands";
import { BASES_MATRIX_VIEW } from "./bases";
import { registerResearchCommands } from "./commands";
import { renderFanBlock } from "./fan/codeBlock";
import { fanEditorExtension } from "./fan/editorExtension";
import { noteResearch } from "./fan/noteResearch";
import { isArgumentNoteFile } from "./fan/noteType";
import { reloadResearchIndex, startResearchIndex } from "./index/researchIndex";
import { QuestionSuggestModal } from "./modals/QuestionSuggestModal";
import { ResearchSettingTab, withDefaults, type ResearchSettings } from "./settings";
import { openNote, type ResearchHost } from "./views/actions";
import { ARGUMENT_TREE_VIEW, ArgumentTreeView } from "./views/ArgumentTreeView";
import { BasesMatrixView, basesMatrixOptions } from "./views/BasesMatrixView";
import { DASHBOARD_VIEW, DashboardView } from "./views/DashboardView";
import {
  EVIDENCE_MATRIX_VIEW,
  EvidenceMatrixView,
  type MatrixFocus,
} from "./views/EvidenceMatrixView";
import { QuestionView } from "./views/QuestionView";
import { FAN_PANEL_VIEW, FanPanel } from "./views/sidebar/FanPanel";
import { REVIEW_PANEL_VIEW, ReviewPanel } from "./views/sidebar/ReviewPanel";
import { TRACKER_VIEW, TrackerPanel } from "./views/sidebar/TrackerPanel";

/** The view types that show one research question ({@link QuestionView} subclasses). */
const QUESTION_VIEWS = [DASHBOARD_VIEW, EVIDENCE_MATRIX_VIEW] as const;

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
    () => void reloadResearchIndex(this, this.index),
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
    registerArgumentCommands(this, this);

    // Read the note type from the metadata cache, as the editor and the FAN panel do: the
    // post-processor context's `frontmatter` was not filled in for code blocks in testing.
    this.registerMarkdownCodeBlockProcessor("fan", (source, el, ctx) => {
      const path = ctx.sourcePath;
      // Obsidian hands over one block at a time; only the note's argument block (its first,
      // which the index holds) is checked against the vault.
      const isArgumentBlock = this.index.fanOf(path)?.text.trimEnd() === source.trimEnd();
      const research = isArgumentBlock ? noteResearch(this.index, path) : undefined;
      renderFanBlock(source, el, {
        isArgumentNote: isArgumentNoteFile(this.app, this.app.vault.getFileByPath(path)),
        ...(research ? { research } : {}),
        findingSource: (id) => this.index.finding(id)?.source.id,
        openNote: (note) => void openNote(this.app, note),
      });
    });
    this.registerEditorExtension(
      fanEditorExtension({
        isArgumentNote: (state) =>
          isArgumentNoteFile(this.app, state.field(editorInfoField, false)?.file),
        research: (state) =>
          noteResearch(this.index, state.field(editorInfoField, false)?.file?.path),
        developPremise: (state, premise) => {
          const path = state.field(editorInfoField, false)?.file?.path;
          if (path) developPremise(this, path, premise);
        },
        // The cache learns about a new `type` only after the edit, and the index about a
        // parent's labels or a finding's text only after its debounce, so check the editor
        // again once they have.
        watchNoteType: (view, recheck) => {
          const ref = this.app.metadataCache.on("changed", (file) => {
            if (view.state.field(editorInfoField, false)?.file === file) recheck();
          });
          const stop = this.index.on("index-updated", recheck);
          return () => {
            this.app.metadataCache.offref(ref);
            stop();
          };
        },
      }),
    );
    this.registerView(FAN_PANEL_VIEW, (leaf) => new FanPanel(leaf, this));
    this.registerView(ARGUMENT_TREE_VIEW, (leaf) => new ArgumentTreeView(leaf, this));
    this.registerView(REVIEW_PANEL_VIEW, (leaf) => new ReviewPanel(leaf, this));
    this.addCommand({
      id: "open-review-panel",
      name: "Open FAN review panel",
      callback: () => void this.openSidebar(REVIEW_PANEL_VIEW),
    });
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

    this.registerView(EVIDENCE_MATRIX_VIEW, (leaf) => new EvidenceMatrixView(leaf, this));
    this.addCommand({
      id: "open-evidence-matrix",
      name: "Open evidence matrix",
      callback: () => this.pickEvidenceMatrix(),
    });
    this.registerBasesView(BASES_MATRIX_VIEW, {
      name: "Evidence matrix",
      icon: "grid-3x3",
      factory: (controller, containerEl) => new BasesMatrixView(controller, containerEl, this),
      options: () => basesMatrixOptions(this),
    });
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
   * dashboards (the research-direction thresholds may have changed) and evidence matrices.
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
    for (const type of QUESTION_VIEWS) {
      for (const leaf of this.app.workspace.getLeavesOfType(type)) {
        if (leaf.view instanceof QuestionView) leaf.view.refresh();
      }
    }
  }

  /**
   * Open the dashboard of the active note when it is a research question; otherwise ask which
   * question to open.
   */
  pickDashboard(): void {
    this.pickQuestion((id) => void this.openDashboard(id));
  }

  /**
   * Reveal the dashboard tab of a question, opening a new tab when none shows it.
   *
   * @param questionId - The question's vault path.
   * @returns A promise that resolves once the tab is shown.
   */
  async openDashboard(questionId: NoteId): Promise<void> {
    await this.openQuestionView(DASHBOARD_VIEW, questionId);
  }

  /**
   * Open the evidence matrix of the question the active note belongs to; ask which question when
   * it belongs to several (offering only those) or to none (offering every question).
   *
   * @remarks
   * `questionsForNote` decides what a question, claim, argument or source note belongs to.
   */
  pickEvidenceMatrix(): void {
    const open = (id: NoteId): void => void this.openEvidenceMatrix(id);
    const active = this.app.workspace.getActiveFile();
    const candidates = active ? questionsForNote(this.index, active.path) : [];
    const [only] = candidates;
    if (candidates.length === 1 && only !== undefined) {
      open(only);
      return;
    }
    new QuestionSuggestModal(
      this.app,
      this.index,
      open,
      candidates.length > 1 ? candidates : undefined,
    ).open();
  }

  /**
   * Reveal the evidence matrix tab of a question, opening a new tab when none shows it.
   *
   * @param questionId - The question's vault path.
   * @param focus - A cell to select or a claim's timeline to show; omitted, the tab is left as
   *   it is.
   * @returns A promise that resolves once the tab is shown.
   */
  async openEvidenceMatrix(questionId: NoteId, focus?: MatrixFocus): Promise<void> {
    const leaf = await this.openQuestionView(EVIDENCE_MATRIX_VIEW, questionId);
    if (focus && leaf.view instanceof EvidenceMatrixView) leaf.view.focusOn(focus);
  }

  /**
   * Use the active note when it is a research question; otherwise ask which question to use.
   *
   * @param open - Called with the question's vault path.
   */
  private pickQuestion(open: (questionId: NoteId) => void): void {
    const active = this.app.workspace.getActiveFile();
    if (active && this.index.note(active.path)?.kind === "research-question") {
      open(active.path);
      return;
    }
    new QuestionSuggestModal(this.app, this.index, open).open();
  }

  /**
   * Reveal the tab of a question view showing a question, opening a new tab when none does.
   *
   * @param type - The view type, one of {@link QUESTION_VIEWS}.
   * @param questionId - The question's vault path.
   * @returns The tab's leaf, once it is shown.
   */
  private async openQuestionView(type: string, questionId: NoteId): Promise<WorkspaceLeaf> {
    const { workspace } = this.app;
    const existing = workspace
      .getLeavesOfType(type)
      // The saved state, not the view: a tab not yet shown since startup has no view loaded.
      .find((l) => l.getViewState().state?.["question"] === questionId);
    const leaf = existing ?? workspace.getLeaf("tab");
    if (!existing) {
      await leaf.setViewState({ type, active: true, state: { question: questionId } });
    }
    await workspace.revealLeaf(leaf);
    return leaf;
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
    await this.openSidebar(FAN_PANEL_VIEW);
  }

  /**
   * Show a sidebar view in the right sidebar, opening it there if it isn't open yet.
   *
   * @param type - The view type.
   * @returns A promise that resolves once the view is revealed.
   */
  async openSidebar(type: string): Promise<void> {
    const { workspace } = this.app;
    let leaf = workspace.getLeavesOfType(type)[0] ?? null;
    if (!leaf) {
      leaf = workspace.getRightLeaf(false);
      await leaf?.setViewState({ type, active: true });
    }
    if (leaf) await workspace.revealLeaf(leaf);
  }

  /**
   * Reveal the argument tree tab of a compound argument, opening a new tab when none shows it.
   *
   * @param rootId - The root argument's vault path.
   * @returns A promise that resolves once the tab is shown.
   */
  async openArgumentTree(rootId: NoteId): Promise<void> {
    const { workspace } = this.app;
    const existing = workspace
      .getLeavesOfType(ARGUMENT_TREE_VIEW)
      .find((l) => l.view instanceof ArgumentTreeView && l.view.argumentId() === rootId);
    const leaf = existing ?? workspace.getLeaf("tab");
    if (!existing) {
      await leaf.setViewState({
        type: ARGUMENT_TREE_VIEW,
        active: true,
        state: { argument: rootId },
      });
    }
    await workspace.revealLeaf(leaf);
  }
}
