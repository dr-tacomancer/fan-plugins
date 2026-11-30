/**
 * A small modal asking for one or more text values, such as a new note's name and topic.
 */
import { Modal, Setting, type App } from "obsidian";

/** One text field of the prompt. */
export interface PromptField {
  /** Key of the value in the submitted record. */
  key: string;
  /** The field's label. */
  name: string;
  /** Help text under the label; undefined for none. */
  desc?: string;
  /** The field's starting text; undefined for empty. */
  value?: string;
}

/** Options for {@link NamePromptModal}. */
export interface PromptOptions {
  /** The modal's title. */
  title: string;
  /** The fields, in order. The first one gets focus. */
  fields: PromptField[];
  /**
   * Called with the values by key. Resolve true to close the modal, false to keep it open
   * (after showing a notice saying what to fix).
   */
  onSubmit: (values: Record<string, string>) => Promise<boolean>;
}

/** Ask for text values for a new note; Enter or the Create button submits. */
export class NamePromptModal extends Modal {
  /** The current values by key. */
  private readonly values: Record<string, string> = {};

  /**
   * Create the modal; call `open()` to show it.
   *
   * @param app - The Obsidian app.
   * @param options - Title, fields and submit handler.
   */
  constructor(
    app: App,
    private readonly options: PromptOptions,
  ) {
    super(app);
  }

  /** Draw the fields and buttons. */
  override onOpen(): void {
    this.setTitle(this.options.title);
    let first: HTMLInputElement | null = null;
    for (const field of this.options.fields) {
      this.values[field.key] = field.value ?? "";
      const setting = new Setting(this.contentEl).setName(field.name);
      if (field.desc) setting.setDesc(field.desc);
      setting.addText((text) => {
        text.setValue(field.value ?? "").onChange((v) => (this.values[field.key] = v));
        text.inputEl.addEventListener("keydown", (e) => {
          if (e.key === "Enter" && !e.isComposing) {
            e.preventDefault();
            void this.submit();
          }
        });
        first ??= text.inputEl;
      });
    }
    new Setting(this.contentEl)
      .addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()))
      .addButton((b) =>
        b
          .setButtonText("Create")
          .setCta()
          .onClick(() => void this.submit()),
      );
    (first as HTMLInputElement | null)?.focus();
  }

  /** Clear the modal's content. */
  override onClose(): void {
    this.contentEl.empty();
  }

  /** Hand the values to the caller; close when it accepts them. */
  private async submit(): Promise<void> {
    if (await this.options.onSubmit({ ...this.values })) this.close();
  }
}
