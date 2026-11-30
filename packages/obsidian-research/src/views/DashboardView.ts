/**
 * The research dashboard view (mockup 1): a tab showing one research question's claims,
 * evidence balance and research directions.
 *
 * @remarks
 * The figures and wording come from `research-core`'s `dashboardModel`; this view only feeds it
 * the settings and the current year. {@link QuestionView} keeps the question and re-renders.
 */
import { dashboardModel, type DashboardModel, type NoteId } from "research-core";
import DashboardComponent from "./Dashboard.svelte";
import { QuestionView } from "./QuestionView";

/** The dashboard's view type. */
export const DASHBOARD_VIEW = "fan-research-dashboard";

/** A tab showing one research question's dashboard. */
export class DashboardView extends QuestionView<DashboardModel> {
  /** The Svelte component that draws the dashboard. */
  protected readonly componentType = DashboardComponent;
  /** The CSS class added to the view's content element. */
  protected readonly contentClass = "fan-dash-view";

  /**
   * The registered view type.
   *
   * @returns The value of {@link DASHBOARD_VIEW}.
   */
  getViewType(): string {
    return DASHBOARD_VIEW;
  }

  /**
   * The tab icon.
   *
   * @returns A Lucide icon name.
   */
  override getIcon(): string {
    return "layout-dashboard";
  }

  /**
   * The tab title for a question title.
   *
   * @param title - The question's title, if known.
   * @returns The question's title, or a generic title before one is set.
   */
  protected displayTextFor(title: string | undefined): string {
    return title ?? "Research dashboard";
  }

  /**
   * Build the dashboard with the research-direction settings and the current year.
   *
   * @param question - The question's vault path.
   * @returns The model, or undefined when the note isn't a research question.
   */
  protected buildModel(question: NoteId): DashboardModel | undefined {
    const { settings, index } = this.host;
    return dashboardModel(index, question, {
      currentYear: new Date().getFullYear(),
      thinBelow: settings.thinBelow,
      recencyYears: settings.recencyYears,
    });
  }
}
