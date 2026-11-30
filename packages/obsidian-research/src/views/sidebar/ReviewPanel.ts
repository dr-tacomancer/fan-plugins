/**
 * The review panel: a right-sidebar view with the semantic-rule checklist (Rules A–D) for the
 * active argument note and buttons that set its form verdict (`docs/implementation-plan.md`
 * §5.2, mockup 3).
 *
 * @remarks
 * Follows the active note. The verdict is written to the note's `fan-verdict` property with
 * `processFrontMatter`; the checklist ticks are not stored.
 */
import { ItemView, TFile, type WorkspaceLeaf } from "obsidian";
import { reviewModel, type FormVerdict, type ReviewModel } from "research-core";
import { mount, unmount } from "svelte";
import type { ResearchHost } from "../actions";
import ReviewComponent from "./Review.svelte";

/** The view type the panel is registered under. */
export const REVIEW_PANEL_VIEW = "fan-research-review-panel";

/** The exports of the mounted Svelte component. */
interface ReviewComponentApi {
  /** Replace what the panel shows. */
  setModel: (model: ReviewModel | null) => void;
}

/** The right-sidebar review panel. */
export class ReviewPanel extends ItemView {
  /** The argument note shown; null when the active note isn't one. */
  private note: string | null = null;
  /** The mounted component; null before `onOpen` and after `onClose`. */
  private component: (ReviewComponentApi & Record<string, unknown>) | null = null;

  /**
   * Create the panel.
   *
   * @param leaf - The leaf it lives in.
   * @param host - The plugin: settings and research index.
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
   * @returns `REVIEW_PANEL_VIEW`.
   */
  getViewType(): string {
    return REVIEW_PANEL_VIEW;
  }

  /**
   * The name shown on the panel's tab.
   *
   * @returns The display name.
   */
  getDisplayText(): string {
    return "FAN review";
  }

  /**
   * The icon shown on the panel's tab.
   *
   * @returns A Lucide icon name.
   */
  override getIcon(): string {
    return "clipboard-check";
  }

  /**
   * Mount the component and start following the active note and the index.
   *
   * @returns A promise that resolves once the panel is ready.
   */
  override async onOpen(): Promise<void> {
    this.component = mount(ReviewComponent, {
      target: this.contentEl,
      props: { onVerdict: (verdict: FormVerdict) => void this.setVerdict(verdict) },
    }) as unknown as ReviewComponentApi & Record<string, unknown>;
    this.registerEvent(this.app.workspace.on("file-open", (file) => this.follow(file)));
    this.register(this.host.index.on("index-updated", () => this.render()));
    this.follow(this.app.workspace.getActiveFile());
  }

  /**
   * Unmount the component.
   *
   * @returns A promise that resolves once the panel is torn down.
   */
  override async onClose(): Promise<void> {
    if (this.component) await unmount(this.component);
    this.component = null;
  }

  /**
   * Show the note that was opened, when it is a file.
   *
   * @param file - The note opened in the main area, or null.
   */
  private follow(file: TFile | null): void {
    if (!file) return;
    this.note = file.path;
    this.render();
  }

  /** Show the checklist for the current note. */
  private render(): void {
    const model = this.note ? reviewModel(this.host.index, this.note) : undefined;
    this.component?.setModel(model ?? null);
  }

  /**
   * Save a form verdict to the note's `fan-verdict` property.
   *
   * @param verdict - The verdict.
   * @returns A promise that resolves once the property is written.
   */
  private async setVerdict(verdict: FormVerdict): Promise<void> {
    const file = this.note ? this.app.vault.getFileByPath(this.note) : null;
    if (!(file instanceof TFile)) return;
    await this.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
      fm["fan-verdict"] = verdict;
    });
  }
}
