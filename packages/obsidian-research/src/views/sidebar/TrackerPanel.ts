/**
 * The research tracker panel (mockup 1, right sidebar): every research question, the most
 * recently linked findings and arguments that no tree reaches.
 *
 * @remarks
 * The rows come from `research-core`'s `trackerModel`; this view re-renders on index updates and
 * hands clicks to the plugin.
 */
import { ItemView, type WorkspaceLeaf } from "obsidian";
import { trackerModel, type NoteId, type TrackerModel, type ViewAction } from "research-core";
import { mount, unmount } from "svelte";
import { runAction, type ResearchHost } from "../actions";
import TrackerComponent from "./Tracker.svelte";

/** The tracker panel's view type. */
export const TRACKER_VIEW = "fan-research-tracker";

/** What the view calls on its Svelte component. */
interface TrackerComponentApi {
  /** Replace what the panel shows. */
  setModel: (model: TrackerModel) => void;
}

/** The research tracker sidebar panel. */
export class TrackerPanel extends ItemView {
  /** The mounted Svelte component; null before `onOpen` and after `onClose`. */
  private component: (TrackerComponentApi & Record<string, unknown>) | null = null;

  /**
   * Create the panel.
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
   * @returns The value of {@link TRACKER_VIEW}.
   */
  getViewType(): string {
    return TRACKER_VIEW;
  }

  /**
   * The panel title.
   *
   * @returns "Research tracker".
   */
  getDisplayText(): string {
    return "Research tracker";
  }

  /**
   * The panel icon.
   *
   * @returns A Lucide icon name.
   */
  override getIcon(): string {
    return "scale";
  }

  /** Mount the component and follow index updates. */
  override async onOpen(): Promise<void> {
    this.component = mount(TrackerComponent, {
      target: this.contentEl,
      props: {
        onOpenQuestion: (id: NoteId) => void this.host.openDashboard(id),
        onAction: (action: ViewAction) => runAction(this.host, action),
      },
    }) as unknown as TrackerComponentApi & Record<string, unknown>;
    this.register(this.host.index.on("index-updated", () => this.refresh()));
    this.refresh();
  }

  /** Unmount the component. */
  override async onClose(): Promise<void> {
    if (this.component) await unmount(this.component);
    this.component = null;
  }

  /** Rebuild the rows from the index. */
  private refresh(): void {
    this.component?.setModel(trackerModel(this.host.index));
  }
}
