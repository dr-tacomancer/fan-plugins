/**
 * The FAN panel: a right-sidebar view listing the FAN diagnostics of the active note, with
 * jump-to-line and quick fixes (`docs/implementation-plan.md` §5.2, mockup 2).
 *
 * @remarks
 * The panel follows the most recent Markdown editor in the main area. It checks the editor's
 * live text, not the saved file, and refreshes shortly after each edit.
 */
import { debounce, ItemView, MarkdownView, type WorkspaceLeaf } from "obsidian";
import { mount, unmount } from "svelte";
import { checkNote, type NoteDiagnostic } from "../../fan/noteDiagnostics";
import { isArgumentNoteFile } from "../../fan/noteType";
import FanPanelComponent from "./FanPanel.svelte";
import { NO_NOTE, panelModel } from "./panelModel";
import type { PanelModel } from "./panelModel";

/** The view type the panel is registered under. */
export const FAN_PANEL_VIEW = "fan-research-fan-panel";

/** How long to wait after an edit before checking again, in milliseconds. */
const REFRESH_DELAY_MS = 300;

/** The exports of the mounted Svelte component. */
interface PanelComponent {
  /** Replace what the panel shows. */
  setModel: (model: PanelModel) => void;
}

/** The right-sidebar FAN panel. */
export class FanPanel extends ItemView {
  /** The editor the panel reports on; null when the main area shows no Markdown note. */
  private target: MarkdownView | null = null;
  /** The mounted component; null before `onOpen` and after `onClose`. */
  private component: (PanelComponent & Record<string, unknown>) | null = null;
  /** The diagnostics behind the rows currently shown, in row order. */
  private shown: NoteDiagnostic[] = [];
  /** Refresh after typing pauses. */
  private readonly refreshSoon = debounce(() => this.refresh(), REFRESH_DELAY_MS, true);

  /**
   * The registered view type.
   *
   * @returns The panel's view type, `FAN_PANEL_VIEW`.
   */
  getViewType(): string {
    return FAN_PANEL_VIEW;
  }

  /**
   * The name shown on the panel's tab.
   *
   * @returns The display name.
   */
  getDisplayText(): string {
    return "FAN";
  }

  /**
   * The icon shown on the panel's tab.
   *
   * @returns A Lucide icon name.
   */
  override getIcon(): string {
    return "list-checks";
  }

  /**
   * Mount the component and start following the workspace.
   *
   * @returns A promise that resolves once the panel is ready.
   */
  override async onOpen(): Promise<void> {
    this.component = mount(FanPanelComponent, {
      target: this.contentEl,
      props: { onSelect: (i: number) => this.select(i), onFix: (i: number) => this.fix(i) },
    }) as unknown as PanelComponent & Record<string, unknown>;

    const { workspace, metadataCache } = this.app;
    this.registerEvent(workspace.on("active-leaf-change", (leaf) => this.follow(leaf)));
    this.registerEvent(
      workspace.on("editor-change", (_editor, info) => {
        if (info === this.target) this.refreshSoon();
      }),
    );
    // The note's `type` may change; the metadata cache updates after the edit.
    this.registerEvent(
      metadataCache.on("changed", (file) => {
        if (file === this.target?.file) this.refreshSoon();
      }),
    );
    this.target = workspace.getActiveViewOfType(MarkdownView) ?? this.latestMarkdownView();
    this.refresh();
  }

  /**
   * Unmount the component.
   *
   * @returns A promise that resolves once the panel is torn down.
   */
  override async onClose(): Promise<void> {
    this.refreshSoon.cancel();
    if (this.component) await unmount(this.component);
    this.component = null;
  }

  /**
   * Track the active leaf: follow Markdown editors, forget the target when the main area shows
   * something else, and ignore sidebar leaves (including this panel).
   *
   * @param leaf - The newly active leaf.
   */
  private follow(leaf: WorkspaceLeaf | null): void {
    if (leaf?.view instanceof MarkdownView) this.target = leaf.view;
    else if (leaf && leaf.getRoot() === this.app.workspace.rootSplit) this.target = null;
    else return;
    this.refresh();
  }

  /**
   * The most recently used Markdown view in the main area, if any.
   *
   * @returns The view, or null.
   */
  private latestMarkdownView(): MarkdownView | null {
    const leaf = this.app.workspace.getMostRecentLeaf(this.app.workspace.rootSplit);
    return leaf?.view instanceof MarkdownView ? leaf.view : null;
  }

  /**
   * Check the target note again and show the result.
   *
   * @returns The diagnostics now shown.
   */
  private refresh(): NoteDiagnostic[] {
    const view = this.target;
    let model: PanelModel = NO_NOTE;
    this.shown = [];
    if (view?.file) {
      const check = checkNote(view.editor.getValue(), {
        isArgumentNote: isArgumentNoteFile(this.app, view.file),
      });
      this.shown = check.diagnostics;
      model = panelModel(view.file.basename, check);
    }
    this.component?.setModel(model);
    return this.shown;
  }

  /**
   * Move the cursor to a row's diagnostic and focus the editor.
   *
   * @param index - The row index.
   */
  private select(index: number): void {
    const view = this.target;
    const d = this.shown[index];
    if (!view || !d) return;
    const pos = view.editor.offsetToPos(d.from);
    this.app.workspace.setActiveLeaf(view.leaf, { focus: true });
    view.editor.setCursor(pos);
    view.editor.scrollIntoView({ from: pos, to: pos }, true);
  }

  /**
   * Apply a row's quick fix.
   *
   * @remarks
   * The rows may be up to {@link REFRESH_DELAY_MS} old, so the note is checked again first and
   * the fix is taken from the matching fresh diagnostic.
   *
   * @param index - The row index.
   */
  private fix(index: number): void {
    const view = this.target;
    const stale = this.shown[index];
    if (!view || !stale) return;
    const fresh = this.refresh().find(
      (d) => d.code === stale.code && d.line === stale.line && d.message === stale.message,
    );
    if (!fresh?.fix) return;
    const { editor } = view;
    editor.replaceRange(
      fresh.fix.insert,
      editor.offsetToPos(fresh.fix.from),
      editor.offsetToPos(fresh.fix.to),
    );
    this.refresh();
  }
}
