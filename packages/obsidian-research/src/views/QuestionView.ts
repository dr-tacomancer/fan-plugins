/**
 * The base of the tabs that show one research question: the research dashboard and the evidence
 * matrix.
 *
 * @remarks
 * It owns what those tabs share: keeping the question in the view state so the tab survives a
 * restart, following a rename of the question note, mounting the Svelte component, re-rendering
 * on index updates, and redrawing the tab title when the question's title changes. A subclass
 * names its view type, icon, title and component, and builds its `research-core` model.
 */
import { ItemView, TFile, type ViewStateResult, type WorkspaceLeaf } from "obsidian";
import type { NoteId, ViewAction } from "research-core";
import { mount, unmount, type Component } from "svelte";
import { runAction, type ResearchHost } from "./actions";

/** The view state saved with the workspace. */
interface QuestionViewState {
  /** The question's vault path. */
  question?: NoteId;
}

/** The props every question view's component takes. */
export interface QuestionComponentProps {
  /** Called when a link or button asks for an action. */
  onAction: (action: ViewAction) => void;
}

/** What a question view calls on its Svelte component. */
interface QuestionComponentApi<Model> {
  /** Replace what the component shows; null says the question no longer exists. */
  setModel: (model: Model | null) => void;
  /** Show the loading state. */
  setLoading: () => void;
}

/** A tab showing one research question through a `research-core` display model. */
export abstract class QuestionView<Model> extends ItemView {
  /** The question shown, as a vault path; null before the state is set. */
  private question: NoteId | null = null;
  /** The tab title Obsidian last drew, to notice when the question's title changes. */
  private shownTitle = "";
  /** The mounted Svelte component; null before `onOpen` and after `onClose`. */
  private component: (QuestionComponentApi<Model> & Record<string, unknown>) | null = null;

  /** The Svelte component that draws the model; it must export `setModel` and `setLoading`. */
  protected abstract readonly componentType: Component<QuestionComponentProps>;
  /** The CSS class added to the view's content element. */
  protected abstract readonly contentClass: string;

  /**
   * Create the view.
   *
   * @param leaf - The leaf it lives in.
   * @param host - The plugin.
   */
  constructor(
    leaf: WorkspaceLeaf,
    protected readonly host: ResearchHost,
  ) {
    super(leaf);
  }

  /**
   * The tab title for a question title.
   *
   * @param title - The question's title; undefined before a question is set or when the index
   *   doesn't know it.
   * @returns The text shown on the tab.
   */
  protected abstract displayTextFor(title: string | undefined): string;

  /**
   * Build the model the component shows.
   *
   * @param question - The question's vault path.
   * @returns The model, or undefined when the note isn't a research question.
   */
  protected abstract buildModel(question: NoteId): Model | undefined;

  /**
   * Props the component takes besides `onAction`.
   *
   * @returns The props; none unless a subclass overrides it.
   */
  protected componentProps(): Record<string, unknown> {
    return {};
  }

  /**
   * The mounted component, for a subclass that calls more than the shared methods.
   *
   * @returns The component's exports, or null before `onOpen` and after `onClose`.
   */
  protected mounted(): unknown {
    return this.component;
  }

  /**
   * The tab title.
   *
   * @returns The subclass's title for the current question.
   */
  getDisplayText(): string {
    return this.displayTextFor(
      (this.question && this.host.index.title(this.question)) ?? undefined,
    );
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
    const { question } = (state ?? {}) as QuestionViewState;
    if (typeof question === "string") this.question = question;
    this.render();
    // Obsidian redraws the tab header after setState, so the title shown is the current one.
    this.shownTitle = this.getDisplayText();
    await super.setState(state, result);
  }

  /** Mount the component and follow index updates and renames. */
  override async onOpen(): Promise<void> {
    this.component = mount(this.componentType, {
      target: this.contentEl,
      props: {
        ...this.componentProps(),
        onAction: (action: ViewAction) => runAction(this.host, action),
      },
    }) as unknown as QuestionComponentApi<Model> & Record<string, unknown>;
    this.contentEl.addClass(this.contentClass);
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
    if (!this.host.index.isLoaded()) {
      this.component.setLoading();
      return;
    }
    this.component.setModel(this.buildModel(this.question) ?? null);
  }

  /** Redraw the tab header when the question's title changed (after a rename or the first load). */
  private syncHeader(): void {
    const title = this.getDisplayText();
    if (title === this.shownTitle) return;
    this.shownTitle = title;
    // Obsidian has no public API to redraw a tab header; setting the same view state again does.
    void this.leaf.setViewState(this.leaf.getViewState());
  }
}
