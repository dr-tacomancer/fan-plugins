/**
 * Claim search for a text input: suggests claims from the research index by name, across all
 * research questions (mockup 5).
 */
import { AbstractInputSuggest, type App } from "obsidian";
import type { Claim, ResearchIndex } from "research-core";

/** At most this many suggestions are shown. */
const LIMIT = 50;

/**
 * The display name of a claim: its note name.
 *
 * @param claim - The claim.
 * @returns The file name without folder or `.md`.
 */
export function claimName(claim: Claim): string {
  return (claim.id.split("/").pop() ?? claim.id).replace(/\.md$/, "");
}

/** Suggest claims as the user types in an input. */
export class ClaimSuggest extends AbstractInputSuggest<Claim> {
  /**
   * Attach claim suggestions to an input.
   *
   * @param app - The Obsidian app.
   * @param inputEl - The input to suggest for.
   * @param index - The research index to search.
   * @param onPick - Called with the claim the user picks.
   */
  constructor(
    app: App,
    private readonly inputEl: HTMLInputElement,
    private readonly index: ResearchIndex,
    private readonly onPick: (claim: Claim) => void,
  ) {
    super(app, inputEl);
  }

  /**
   * Claims whose name contains every word of the query, case-insensitively.
   *
   * @param query - The input's text.
   * @returns Matching claims, by name.
   */
  protected getSuggestions(query: string): Claim[] {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return this.index
      .claims()
      .filter((c) => {
        const name = claimName(c).toLowerCase();
        return words.every((w) => name.includes(w));
      })
      .sort((a, b) => claimName(a).localeCompare(claimName(b)))
      .slice(0, LIMIT);
  }

  /**
   * Show a claim: its name, with its folder below.
   *
   * @param claim - The claim.
   * @param el - The suggestion element to fill.
   */
  renderSuggestion(claim: Claim, el: HTMLElement): void {
    el.createDiv({ text: claimName(claim) });
    el.createEl("small", { text: claim.id, cls: "fan-muted" });
  }

  /**
   * Put the picked claim's name in the input and report it.
   *
   * @param claim - The picked claim.
   */
  override selectSuggestion(claim: Claim): void {
    this.setValue(claimName(claim));
    this.inputEl.dispatchEvent(new Event("input"));
    this.onPick(claim);
    this.close();
  }
}
