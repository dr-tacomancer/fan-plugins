/**
 * A small modal asking the user to confirm a destructive action, such as removing an evidence
 * link.
 */
import { Modal, Setting, type App } from "obsidian";

/** Options for {@link ConfirmModal}. */
export interface ConfirmOptions {
  /** The modal's title. */
  title: string;
  /** What will happen, in a sentence or two. */
  message: string;
  /** The confirm button's text, such as "Remove". */
  confirmText: string;
  /** Called once the user confirms; not called when they cancel or close the modal. */
  onConfirm: () => void;
}

/** Ask before a destructive action; the confirm button is styled as a warning. */
export class ConfirmModal extends Modal {
  /**
   * Create the modal; call `open()` to show it.
   *
   * @param app - The Obsidian app.
   * @param options - Title, message, button text and the action to run.
   */
  constructor(
    app: App,
    private readonly options: ConfirmOptions,
  ) {
    super(app);
  }

  /** Draw the message and buttons. */
  override onOpen(): void {
    this.setTitle(this.options.title);
    this.contentEl.createEl("p", { text: this.options.message });
    new Setting(this.contentEl)
      .addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()))
      .addButton((b) =>
        b
          .setButtonText(this.options.confirmText)
          // setDestructive replaces this from Obsidian 1.13; minAppVersion is 1.9.
          .setWarning()
          .onClick(() => {
            this.close();
            this.options.onConfirm();
          }),
      );
  }

  /** Clear the modal's content. */
  override onClose(): void {
    this.contentEl.empty();
  }
}
