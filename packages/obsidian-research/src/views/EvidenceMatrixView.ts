/**
 * The evidence matrix view (mockup 4): a tab showing one research question's sources against its
 * claims, with the stance and weight of each evidence link, and the evidence behind a selected
 * cell, and a timeline of one claim's evidence.
 *
 * @remarks
 * The rows, columns, chips, the cell detail and the timeline come from `research-core`'s
 * `matrixModel`, `cellDetailModel` and `timelineModel`; this view feeds them the weight scale and
 * the current year, and keeps the selected cell and the timeline's claim.
 * {@link QuestionView} keeps the question and re-renders.
 */
import { TFile } from "obsidian";
import {
  cellDetailModel,
  matrixModel,
  timelineModel,
  type BasesMatrixSection,
  type CellDetailModel,
  type MatrixModel,
  type NoteId,
  type TimelineModel,
} from "research-core";
import EvidenceMatrixComponent from "./EvidenceMatrix.svelte";
import { QuestionView } from "./QuestionView";

/** The evidence matrix's view type. */
export const EVIDENCE_MATRIX_VIEW = "fan-research-evidence-matrix";

/** What the matrix component shows: the grid, the selected cell's detail and the timeline. */
export type EvidenceMatrixModel = MatrixExtras & (TabRows | BasesRows);

/** The tab's grid, drawn from the matrix's own rows. */
interface TabRows {
  /** The grid. */
  matrix: MatrixModel;
  /** Never set: the tab has no groups. */
  sections?: never;
}

/** The Bases view's grid, drawn from the Base's groups. */
interface BasesRows {
  /** The grid's question, columns and weight scale. */
  matrix: Omit<MatrixModel, "rows">;
  /** The rows, in headed runs. */
  sections: BasesMatrixSection[];
}

/** What the matrix component shows around the rows. */
interface MatrixExtras {
  /** The selected cell's evidence; null when no cell is selected. */
  detail: CellDetailModel | null;
  /** The timeline of the timeline's claim; null when the question has no claims. */
  timeline: TimelineModel | null;
  /** "n of m sources shown"; set only by the Bases view. */
  countLine?: string;
  /** Why no row is shown, when the default wording would be wrong. */
  emptyMessage?: string;
}

/** What to bring up in the tab: one cell's evidence, or one claim's timeline. */
export type MatrixFocus =
  | {
      /** Select a cell. */
      kind: "cell";
      /** The cell's source note. */
      source: NoteId;
      /** The cell's claim note. */
      claim: NoteId;
    }
  | {
      /** Show a timeline. */
      kind: "timeline";
      /** The claim whose timeline it is. */
      claim: NoteId;
    };

/** What the tab calls on its component besides the {@link QuestionView} methods. */
interface TimelineComponentApi {
  /** Scroll the timeline into view. */
  showTimeline: () => Promise<void>;
}

/** A selected cell, kept by its notes so it survives re-renders. */
interface Selection {
  /** The source note. */
  source: NoteId;
  /** The claim note. */
  claim: NoteId;
}

/** A tab showing one research question's evidence matrix. */
export class EvidenceMatrixView extends QuestionView<EvidenceMatrixModel> {
  /** The Svelte component that draws the matrix. */
  protected readonly componentType = EvidenceMatrixComponent;
  /** The CSS class added to the view's content element. */
  protected readonly contentClass = "fan-matrix-view";
  /** The selected cell; null when none is. */
  private selection: Selection | null = null;
  /**
   * The claim the timeline shows: the selected cell's claim or the last column header clicked;
   * null (or a claim no longer in the matrix) means the first column.
   */
  private timelineClaim: NoteId | null = null;

  /**
   * The registered view type.
   *
   * @returns The value of {@link EVIDENCE_MATRIX_VIEW}.
   */
  getViewType(): string {
    return EVIDENCE_MATRIX_VIEW;
  }

  /**
   * The tab icon.
   *
   * @returns A Lucide icon name.
   */
  override getIcon(): string {
    return "grid-3x3";
  }

  /** Mount the component, then follow renames of the selected cell's and the timeline's notes. */
  override async onOpen(): Promise<void> {
    await super.onOpen();
    this.registerEvent(
      this.app.vault.on("rename", (file, oldPath) => {
        if (!(file instanceof TFile)) return;
        // Only the ids change here; the index re-renders the view once it has the renamed note.
        if (this.selection?.source === oldPath) this.selection.source = file.path;
        if (this.selection?.claim === oldPath) this.selection.claim = file.path;
        if (this.timelineClaim === oldPath) this.timelineClaim = file.path;
      }),
    );
  }

  /**
   * Select a cell, or show a claim's timeline and scroll to it, as a click in the tab would.
   *
   * @param focus - The cell or the timeline's claim.
   */
  focusOn(focus: MatrixFocus): void {
    if (focus.kind === "cell") {
      this.select(focus.source, focus.claim);
      return;
    }
    this.showClaim(focus.claim);
    void (this.mounted() as TimelineComponentApi | null)?.showTimeline();
  }

  /** Select a cell and move the timeline to its claim. */
  private select(source: NoteId, claim: NoteId): void {
    this.selection = { source, claim };
    this.showClaim(claim);
  }

  /** Show a claim's timeline, keeping the selection. */
  private showClaim(claim: NoteId): void {
    this.timelineClaim = claim;
    this.refresh();
  }

  /**
   * The component's selection callbacks: selecting a cell also moves the timeline to its claim;
   * choosing a column's timeline keeps the selection.
   *
   * @returns The `onSelect` and `onTimelineClaim` props.
   */
  protected override componentProps(): Record<string, unknown> {
    return {
      onSelect: (source: NoteId, claim: NoteId) => this.select(source, claim),
      onTimelineClaim: (claim: NoteId) => this.showClaim(claim),
    };
  }

  /**
   * The tab title for a question title.
   *
   * @param title - The question's title, if known.
   * @returns "Matrix: " and the question's title, or a generic title before one is set.
   */
  protected displayTextFor(title: string | undefined): string {
    return title ? `Matrix: ${title}` : "Evidence matrix";
  }

  /**
   * Build the matrix and the selected cell's detail with the configured weight scale, clearing
   * the selection when its cell no longer exists, and the timeline up to the current year.
   *
   * @param question - The question's vault path.
   * @returns The model, or undefined when the note isn't a research question.
   */
  protected buildModel(question: NoteId): EvidenceMatrixModel | undefined {
    const weights = this.host.settings.weights;
    const matrix = matrixModel(this.host.index, question, { weights });
    if (!matrix) return undefined;
    const { selection } = this;
    const detail = selection
      ? cellDetailModel(this.host.index, question, selection.source, selection.claim, { weights })
      : undefined;
    if (!detail) this.selection = null;
    const claim =
      matrix.columns.find((c) => c.id === this.timelineClaim)?.id ?? matrix.columns[0]?.id;
    const timeline =
      claim === undefined
        ? undefined
        : timelineModel(this.host.index, claim, { currentYear: new Date().getFullYear() });
    return { matrix, detail: detail ?? null, timeline: timeline ?? null };
  }
}
