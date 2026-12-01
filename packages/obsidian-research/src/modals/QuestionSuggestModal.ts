/**
 * A fuzzy picker over the vault's research questions, for "Open research dashboard" and "Open
 * evidence matrix" when the active note doesn't settle which question to open.
 */
import { FuzzySuggestModal, type App } from "obsidian";
import type { NoteId, ResearchIndex } from "research-core";

/** Pick a research question by title. */
export class QuestionSuggestModal extends FuzzySuggestModal<NoteId> {
  /**
   * Create the picker; call `open()` to show it.
   *
   * @param app - The Obsidian app.
   * @param index - The research index whose questions are offered.
   * @param onChoose - Called with the chosen question's id.
   * @param only - The questions to offer, by id; every question when omitted.
   */
  constructor(
    app: App,
    private readonly index: ResearchIndex,
    private readonly onChoose: (id: NoteId) => void,
    private readonly only?: readonly NoteId[],
  ) {
    super(app);
    this.setPlaceholder("Research question…");
  }

  /**
   * The questions offered.
   *
   * @returns Their ids: the `only` list as given, else every question ordered by id.
   */
  getItems(): NoteId[] {
    return this.only ? [...this.only] : this.index.questions().map((q) => q.id);
  }

  /**
   * The text a question is matched and shown by.
   *
   * @param id - The question's id.
   * @returns Its title.
   */
  getItemText(id: NoteId): string {
    return this.index.title(id) ?? id;
  }

  /**
   * Hand the chosen question to the caller.
   *
   * @param id - The question's id.
   */
  onChooseItem(id: NoteId): void {
    this.onChoose(id);
  }
}
