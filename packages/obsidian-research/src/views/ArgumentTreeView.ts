/**
 * The argument tree view: a tab showing one compound argument as a tree of notes, with premise
 * and defeater status and builder actions (`docs/implementation-plan.md` §5.2, mockup 3).
 *
 * @remarks
 * The view stores the root argument's path in its view state, so the tab survives a restart, and
 * follows the note when it is renamed. It redraws whenever the research index changes.
 */
import { ItemView, TFile, type ViewStateResult, type WorkspaceLeaf } from "obsidian";
import {
  argumentTreeModel,
  type ArgumentTreeModel,
  type NoteId,
  type ViewAction,
} from "research-core";
import { mount, unmount } from "svelte";
import { exportToClipboard } from "../argumentCommands";
import { runAction, type ResearchHost } from "./actions";
import ArgumentTreeComponent from "./ArgumentTree.svelte";

/** The view type the argument tree is registered under. */
export const ARGUMENT_TREE_VIEW = "fan-research-argument-tree";

/** The view state saved with the workspace layout. */
interface TreeState {
  /** The root argument's vault path. */
  argument?: NoteId;
}

/** The exports of the mounted Svelte component. */
interface TreeComponentApi {
  /** Replace what the tree shows. */
  setModel: (model: ArgumentTreeModel | null) => void;
  /** Show the loading state. */
  setLoading: () => void;
}

/** A tab showing one argument tree. */
export class ArgumentTreeView extends ItemView {
  /** The root argument shown; null until the view state names one. */
  private argument: NoteId | null = null;
  /** The mounted component; null before `onOpen` and after `onClose`. */
  private component: (TreeComponentApi & Record<string, unknown>) | null = null;

  /**
   * Create the view.
   *
   * @param leaf - The leaf it lives in.
   * @param host - The plugin: settings, index and actions.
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
   * @returns `ARGUMENT_TREE_VIEW`.
   */
  getViewType(): string {
    return ARGUMENT_TREE_VIEW;
  }

  /**
   * The tab's title.
   *
   * @returns The root argument's title, or a generic name.
   */
  getDisplayText(): string {
    return (this.argument && this.host.index.title(this.argument)) ?? "Argument tree";
  }

  /**
   * The tab's icon.
   *
   * @returns A Lucide icon name.
   */
  override getIcon(): string {
    return "git-fork";
  }

  /**
   * The root argument shown.
   *
   * @returns Its path, or null.
   */
  argumentId(): NoteId | null {
    return this.argument;
  }

  /**
   * The view state saved with the layout.
   *
   * @returns The state, including the root argument's path.
   */
  override getState(): Record<string, unknown> {
    return { ...super.getState(), argument: this.argument ?? undefined };
  }

  /**
   * Restore or change the root argument shown.
   *
   * @param state - The view state.
   * @param result - Obsidian's result object.
   * @returns A promise that resolves once the view is updated.
   */
  override async setState(state: unknown, result: ViewStateResult): Promise<void> {
    const { argument } = (state ?? {}) as TreeState;
    if (typeof argument === "string") this.argument = argument;
    this.render();
    await super.setState(state, result);
  }

  /**
   * Mount the component and start following the index.
   *
   * @returns A promise that resolves once the view is ready.
   */
  override async onOpen(): Promise<void> {
    this.component = mount(ArgumentTreeComponent, {
      target: this.contentEl,
      props: {
        onAction: (action: ViewAction) => runAction(this.host, action),
        onExport: () => {
          if (this.argument) void exportToClipboard(this.host, this.argument);
        },
      },
    }) as unknown as TreeComponentApi & Record<string, unknown>;
    this.contentEl.addClass("fan-dash-view");
    this.register(this.host.index.on("index-updated", () => this.render()));
    this.registerEvent(
      this.app.vault.on("rename", (file, oldPath) => {
        if (file instanceof TFile && oldPath === this.argument) {
          this.argument = file.path;
          this.app.workspace.requestSaveLayout();
        }
      }),
    );
    this.render();
  }

  /**
   * Unmount the component.
   *
   * @returns A promise that resolves once the view is torn down.
   */
  override async onClose(): Promise<void> {
    if (this.component) await unmount(this.component);
    this.component = null;
  }

  /** Show the current tree. */
  private render(): void {
    if (!this.component) return;
    if (!this.host.index.isLoaded()) {
      this.component.setLoading();
      return;
    }
    const model = this.argument ? argumentTreeModel(this.host.index, this.argument) : undefined;
    this.component.setModel(model ?? null);
  }
}
