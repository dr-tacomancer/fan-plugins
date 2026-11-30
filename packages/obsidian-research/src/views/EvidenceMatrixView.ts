/**
 * The evidence matrix view (mockup 4): a tab showing one research question's sources against its
 * claims, with the stance and weight of each evidence link.
 *
 * @remarks
 * The rows, columns and chips come from `research-core`'s `matrixModel`; this view only feeds it
 * the weight scale. {@link QuestionView} keeps the question and re-renders.
 */
import { matrixModel, type MatrixModel, type NoteId } from "research-core";
import EvidenceMatrixComponent from "./EvidenceMatrix.svelte";
import { QuestionView } from "./QuestionView";

/** The evidence matrix's view type. */
export const EVIDENCE_MATRIX_VIEW = "fan-research-evidence-matrix";

/** A tab showing one research question's evidence matrix. */
export class EvidenceMatrixView extends QuestionView<MatrixModel> {
  /** The Svelte component that draws the matrix. */
  protected readonly componentType = EvidenceMatrixComponent;
  /** The CSS class added to the view's content element. */
  protected readonly contentClass = "fan-matrix-view";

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
   * Build the matrix with the configured weight scale.
   *
   * @param question - The question's vault path.
   * @returns The model, or undefined when the note isn't a research question.
   */
  protected buildModel(question: NoteId): MatrixModel | undefined {
    return matrixModel(this.host.index, question, { weights: this.host.settings.weights });
  }
}
