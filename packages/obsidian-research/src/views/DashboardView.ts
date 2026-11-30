/**
 * The research dashboard view (mockup 1): a tab showing one research question's claims,
 * evidence balance and research directions.
 *
 * @remarks
 * The figures and wording come from `research-core`'s `dashboardModel`; this view only feeds it
 * the settings and the current year, re-renders on index updates, and keeps its question in the
 * view state so the tab survives a restart.
 */
import { ItemView, TFile, type ViewStateResult, type WorkspaceLeaf } from "obsidian";
import { dashboardModel, type DashboardModel, type NoteId, type ViewAction } from "research-core";
import { mount, unmount } from "svelte";
import { runAction, type ResearchHost } from "./actions";
import DashboardComponent from "./Dashboard.svelte";

/** The dashboard's view type. */
export const DASHBOARD_VIEW = "fan-research-dashboard";

/** The view state saved with the workspace. */
interface DashboardState {
  /** The question's vault path. */
  question?: NoteId;
}

/** What the view calls on its Svelte component. */
interface DashboardComponentApi {
  /** Replace what the dashboard shows; null says the question no longer exists. */
  setModel: (model: DashboardModel | null) => void;
  /** Show the loading state. */
  setLoading: () => void;
}

/** A tab showing one research question's dashboard. */
export class DashboardView extends ItemView {
  /** The question shown, as a vault path; null before the state is set. */
  private question: NoteId | null = null;
  /** The tab title Obsidian last drew, to notice when the question's title changes. */
  private shownTitle = "";
  /** The mounted Svelte component; null before `onOpen` and after `onClose`. */
  private component: (DashboardComponentApi & Record<string, unknown>) | null = null;

  /**
   * Create the view.
   *
   * @param leaf - The leaf it lives in.
   * @param host - The plugin.
   */
  constructor(
    leaf: WorkspaceLeaf,
    private readonly host: ResearchHost,
  ) {
    super(leaf);
  }

  /**
   * The registered view type.
   *
   * @returns The value of {@link DASHBOARD_VIEW}.
   */
  getViewType(): string {
    return DASHBOARD_VIEW;
  }

  /**
   * The tab title.
   *
   * @returns The question's title, or a generic title before one is set.
   */
  getDisplayText(): string {
    return (this.question && this.host.index.title(this.question)) ?? "Research dashboard";
  }

  /**
   * The tab icon.
   *
   * @returns A Lucide icon name.
   */
  override getIcon(): string {
    return "layout-dashboard";
  }

  /**
   * The question this view shows.
   *
   * @returns Its vault path, or null.
   */
  questionId(): NoteId | null {
    return this.question;
  }

  /**
   * Save the question with the workspace.
   *
   * @returns The view state.
   */
  override getState(): Record<string, unknown> {
    return { ...super.getState(), question: this.question ?? undefined };
  }

  /**
   * Restore the question from the workspace, or show a new one.
   *
   * @param state - The saved state.
   * @param result - Passed through to Obsidian.
   */
  override async setState(state: unknown, result: ViewStateResult): Promise<void> {
    const { question } = (state ?? {}) as DashboardState;
    if (typeof question === "string") this.question = question;
    this.render();
    // Obsidian redraws the tab header after setState, so the title shown is the current one.
    this.shownTitle = this.getDisplayText();
    await super.setState(state, result);
  }

  /** Mount the component and follow index updates and renames. */
  override async onOpen(): Promise<void> {
    this.component = mount(DashboardComponent, {
      target: this.contentEl,
      props: { onAction: (action: ViewAction) => runAction(this.host, action) },
    }) as unknown as DashboardComponentApi & Record<string, unknown>;
    this.contentEl.addClass("fan-dash-view");
    this.register(this.host.index.on("index-updated", () => this.refresh()));
    this.registerEvent(
      this.app.vault.on("rename", (file, oldPath) => {
        if (file instanceof TFile && oldPath === this.question) {
          this.question = file.path;
          this.app.workspace.requestSaveLayout();
        }
      }),
    );
    this.refresh();
  }

  /** Unmount the component. */
  override async onClose(): Promise<void> {
    if (this.component) await unmount(this.component);
    this.component = null;
  }

  /** Rebuild the model from the index and the current settings, and update the tab title. */
  refresh(): void {
    this.render();
    this.syncHeader();
  }

  /** Rebuild the model from the index and the current settings. */
  private render(): void {
    if (!this.component) return;
    if (this.question === null) {
      this.component.setModel(null);
      return;
    }
    const { settings, index } = this.host;
    if (!index.isLoaded()) {
      this.component.setLoading();
      return;
    }
    this.component.setModel(
      dashboardModel(index, this.question, {
        currentYear: new Date().getFullYear(),
        thinBelow: settings.thinBelow,
        recencyYears: settings.recencyYears,
      }) ?? null,
    );
  }

  /** Redraw the tab header when the question's title has changed (after a rename or the first load). */
  private syncHeader(): void {
    const title = this.getDisplayText();
    if (title === this.shownTitle) return;
    this.shownTitle = title;
    // Obsidian has no public API to redraw a tab header; setting the same view state again does.
    void this.leaf.setViewState(this.leaf.getViewState());
  }
}
