/**
 * The evidence matrix as a Bases view (ADR-0006): the Base supplies the source rows, filtered,
 * sorted and grouped, and the research index supplies the claim columns, cells and balances.
 *
 * @remarks
 * `research-core`'s `basesMatrixModel` decides what is shown and `EvidenceMatrix.svelte` draws
 * it read-only. A click on a cell or on a claim's balance opens the matrix tab there.
 */
import { BasesView, type BasesAllOptions, type QueryController } from "obsidian";
import { basesMatrixModel, LOADING_MESSAGE, type NoteId, type ViewAction } from "research-core";
import { mount, unmount } from "svelte";
import { BASES_MATRIX_VIEW, HOST_NOTE_FORMULA, HOST_NOTE_OPTION, QUESTION_OPTION } from "../bases";
import { runAction, type ResearchHost } from "./actions";
import EvidenceMatrixComponent from "./EvidenceMatrix.svelte";
import type { EvidenceMatrixModel } from "./EvidenceMatrixView";

/**
 * The options offered under the view's "Configure view" menu.
 *
 * @param host - The plugin, to offer only research question notes.
 * @returns The question to show, and the formula that names the embedding note.
 */
export function basesMatrixOptions(host: ResearchHost): BasesAllOptions[] {
  return [
    {
      type: "file",
      key: QUESTION_OPTION,
      displayName: "Research question",
      placeholder: "The embedding note",
      filter: (file) => host.index.note(file.path)?.kind === "research-question",
    },
    {
      type: "formula",
      key: HOST_NOTE_OPTION,
      displayName: "Embedding note formula",
      default: HOST_NOTE_FORMULA,
      placeholder: HOST_NOTE_FORMULA,
    },
  ];
}

/** What this view calls on the matrix component. */
interface MatrixComponentApi {
  /** Replace what the component shows. */
  setModel: (model: EvidenceMatrixModel) => void;
}

/** A Bases view drawing a research question's evidence matrix over the Base's sources. */
export class BasesMatrixView extends BasesView {
  /** The registered view type. */
  readonly type = BASES_MATRIX_VIEW;
  /** The element the view draws in. */
  private readonly root: HTMLElement;
  /** The mounted grid; null while a message is shown instead. */
  private component: (MatrixComponentApi & Record<string, unknown>) | null = null;

  /** The question of the grid last drawn, for its clicks. */
  private question: NoteId = "";

  /**
   * Create the view and follow index updates until it unloads.
   *
   * @param controller - The Base's query controller.
   * @param containerEl - The element below the Bases toolbar.
   * @param host - The plugin.
   */
  constructor(
    controller: QueryController,
    containerEl: HTMLElement,
    private readonly host: ResearchHost,
  ) {
    super(controller);
    this.root = containerEl.createDiv({ cls: "fan-matrix-view fan-bases-matrix" });
    // Evidence links are nested properties, so the Base's own refresh can't be relied on.
    this.register(host.index.on("index-updated", () => this.render()));
  }

  /** Redraw with the Base's new results. */
  onDataUpdated(): void {
    this.render();
  }

  /** Unmount the grid. */
  override onunload(): void {
    this.unmountGrid();
  }

  /** Draw the matrix over the Base's results, or the message that replaces it. */
  private render(): void {
    // The index can update before the Base has run its query.
    if (!this.data) return;
    const { index, settings } = this.host;
    if (!index.isLoaded()) {
      this.showMessage(LOADING_MESSAGE);
      return;
    }
    const picked = this.config.get(QUESTION_OPTION);
    const model = basesMatrixModel(index, {
      embeddingNote: this.config.getEvaluatedFormula(this, HOST_NOTE_OPTION).toString(),
      ...(typeof picked === "string" ? { pickedQuestion: picked } : {}),
      groups: this.data.groupedData.map((group) => ({
        ...(group.hasKey() ? { value: String(group.key) } : {}),
        notes: group.entries.map((entry) => entry.file.path),
      })),
      // Obsidian gives an ungrouped view's one group no key, and a grouped view's notes without a
      // value a null key, which hasKey() alone can't tell apart.
      grouped: this.data.groupedData.some((group) => group.key !== undefined),
      sorted: this.config.getSort().length > 0,
      weights: settings.weights,
    });
    if (model.kind === "message") {
      this.showMessage(model.message);
      return;
    }
    this.grid(model.matrix.question.id).setModel({
      matrix: model.matrix,
      detail: null,
      timeline: null,
      sections: model.groups,
      ...(model.countLine === undefined ? {} : { countLine: model.countLine }),
      ...(model.emptyMessage === undefined ? {} : { emptyMessage: model.emptyMessage }),
    });
  }

  /** The mounted grid, mounting it first if needed; its clicks then open `question`'s tab. */
  private grid(question: NoteId): MatrixComponentApi {
    this.question = question;
    if (this.component) return this.component;
    this.root.empty();
    this.component = mount(EvidenceMatrixComponent, {
      target: this.root,
      props: {
        readOnly: true,
        onAction: (action: ViewAction) => runAction(this.host, action),
        onSelect: (source: NoteId, claim: NoteId) =>
          void this.host.openEvidenceMatrix(this.question, { kind: "cell", source, claim }),
        onTimelineClaim: (claim: NoteId) =>
          void this.host.openEvidenceMatrix(this.question, { kind: "timeline", claim }),
      },
    }) as unknown as MatrixComponentApi & Record<string, unknown>;
    return this.component;
  }

  /** Replace the grid with a line of text. */
  private showMessage(message: string): void {
    this.unmountGrid();
    this.root.empty();
    this.root.createEl("p", { cls: "fan-dash-empty", text: message });
  }

  /** Remove the grid. */
  private unmountGrid(): void {
    if (this.component) void unmount(this.component);
    this.component = null;
  }
}
