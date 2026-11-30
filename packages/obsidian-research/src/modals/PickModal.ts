/**
 * A fuzzy picker over a list of labelled choices, for commands that need the user to pick a
 * claim, a premise or a defeater.
 */
import { FuzzySuggestModal, type App } from "obsidian";

/** One choice. */
export interface Choice<T> {
  /** The text shown and matched. */
  text: string;
  /** The value handed back when chosen. */
  value: T;
}

/** Pick one of a list of choices. */
export class PickModal<T> extends FuzzySuggestModal<Choice<T>> {
  /**
   * Create the picker; call `open()` to show it.
   *
   * @param app - The Obsidian app.
   * @param choices - The choices, in display order.
   * @param placeholder - The search field's placeholder.
   * @param onChoose - Called with the chosen value.
   */
  constructor(
    app: App,
    private readonly choices: readonly Choice<T>[],
    placeholder: string,
    private readonly onChoose: (value: T) => void,
  ) {
    super(app);
    this.setPlaceholder(placeholder);
  }

  /**
   * The choices offered.
   *
   * @returns The choices.
   */
  getItems(): Choice<T>[] {
    return [...this.choices];
  }

  /**
   * The text a choice is matched and shown by.
   *
   * @param choice - The choice.
   * @returns Its text.
   */
  getItemText(choice: Choice<T>): string {
    return choice.text;
  }

  /**
   * Hand the chosen value to the caller.
   *
   * @param choice - The choice.
   */
  onChooseItem(choice: Choice<T>): void {
    this.onChoose(choice.value);
  }
}
