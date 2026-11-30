/**
 * The Link-evidence modal (mockup 5, `docs/implementation-plan.md` §4.3): record a finding of a
 * source, or pick an existing one, and link it to a claim with a stance, weight and note.
 *
 * @remarks
 * Writes the source's frontmatter in one `processFrontMatter` call, so a failure (such as an
 * `evidence` property that isn't a list) changes nothing.
 */
import { Modal, Notice, Setting, type App, type ButtonComponent, type TFile } from "obsidian";
import {
  addFinding,
  linkEvidence,
  newFindingId,
  parseNote,
  STANCES,
  type Claim,
  type Finding,
  type ResearchIndex,
  type Stance,
} from "research-core";
import { resolveLink, wikilinkTo } from "../model/metadataSource";
import { ClaimSuggest, claimName } from "./ClaimSuggest";

/** The dropdown value for "record a new finding". */
const NEW_FINDING = "";

/** Labels for stances, in display order. */
const STANCE_LABELS: Record<Stance, string> = {
  supports: "Supports",
  contradicts: "Contradicts",
  qualifies: "Qualifies",
  related: "Related",
};

/** What the modal needs from the plugin. */
export interface LinkEvidenceContext {
  /** The research index, for claims, findings and id collisions. */
  index: ResearchIndex;
  /** The configured weight scale, weakest first. */
  weights: readonly string[];
}

/** The Link-evidence modal for one source note. */
export class LinkEvidenceModal extends Modal {
  /** The existing finding picked, or {@link NEW_FINDING}. */
  private findingId = NEW_FINDING;
  /** Text of a new finding. */
  private findingText: string;
  /** Locator of a new finding. */
  private locator = "";
  /** The claim picked; null until one is. */
  private claim: Claim | null = null;
  /** The chosen stance. */
  private stance: Stance = "supports";
  /** The chosen weight. */
  private weight: string;
  /** The note on the link. */
  private note = "";
  /** The submit button, enabled once the link is complete. */
  private submitButton: ButtonComponent | null = null;
  /** Rows that only apply to a new finding. */
  private newFindingRows: Setting[] = [];

  /**
   * Create the modal; call `open()` to show it.
   *
   * @param app - The Obsidian app.
   * @param ctx - The research index and weight scale.
   * @param source - The source note to write to.
   * @param initialText - Starting text for a new finding (the editor's selection or line).
   */
  constructor(
    app: App,
    private readonly ctx: LinkEvidenceContext,
    private readonly source: TFile,
    initialText: string,
  ) {
    super(app);
    this.findingText = initialText;
    this.weight = ctx.weights[Math.floor((ctx.weights.length - 1) / 2)] ?? "";
  }

  /** Draw the form. */
  override onOpen(): void {
    this.setTitle("Link evidence");
    const el = this.contentEl;
    el.createEl("p", { text: `From ${this.source.basename}`, cls: "fan-muted" });

    const findings = this.existingFindings();
    if (findings.length > 0) {
      new Setting(el)
        .setName("Finding")
        .setDesc("Record a new finding, or link one this source already lists.")
        .addDropdown((d) => {
          d.addOption(NEW_FINDING, "New finding");
          for (const f of findings) d.addOption(f.id, truncate(f.text, 60));
          d.onChange((v) => {
            this.findingId = v;
            for (const row of this.newFindingRows) row.settingEl.toggle(v === NEW_FINDING);
            this.refreshSubmit();
          });
        });
    }
    this.newFindingRows = [
      new Setting(el)
        .setName(findings.length > 0 ? "New finding" : "Finding")
        .setDesc("One proposition saying what the source shows.")
        .addTextArea((t) => {
          t.setValue(this.findingText).onChange((v) => {
            this.findingText = v;
            this.refreshSubmit();
          });
          t.inputEl.rows = 3;
        }),
      new Setting(el)
        .setName("Locator")
        .setDesc("Where the source reports it, such as a page or table.")
        .addText((t) => t.setPlaceholder("p. 7, Table 3").onChange((v) => (this.locator = v))),
    ];

    new Setting(el)
      .setName("Claim")
      .setDesc("Search claims across your research questions.")
      .addSearch((s) => {
        new ClaimSuggest(this.app, s.inputEl, this.ctx.index, (claim) => {
          this.claim = claim;
          this.refreshSubmit();
        });
        s.onChange((v) => {
          // Typing after a pick clears it, unless the text still names a claim exactly.
          this.claim = this.ctx.index.claims().find((c) => claimName(c) === v.trim()) ?? null;
          this.refreshSubmit();
        });
      });
    new Setting(el)
      .setName("Stance")
      .setDesc("How the finding bears on the claim.")
      .addDropdown((d) => {
        for (const s of STANCES) d.addOption(s, STANCE_LABELS[s]);
        d.setValue(this.stance).onChange((v) => (this.stance = v as Stance));
      });
    new Setting(el).setName("Weight").addDropdown((d) => {
      for (const w of this.ctx.weights) d.addOption(w, w.charAt(0).toUpperCase() + w.slice(1));
      d.setValue(this.weight).onChange((v) => (this.weight = v));
    });
    new Setting(el).setName("Note").addText((t) => t.onChange((v) => (this.note = v)));

    new Setting(el)
      .addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()))
      .addButton((b) => {
        this.submitButton = b
          .setButtonText("Link evidence")
          .setCta()
          .onClick(() => void this.submit());
      });
    this.refreshSubmit();
  }

  /** Clear the modal's content. */
  override onClose(): void {
    this.contentEl.empty();
  }

  /**
   * The findings this source already lists, from the index.
   *
   * @returns The findings, in written order; empty when the index doesn't know the source yet.
   */
  private existingFindings(): Finding[] {
    const note = this.ctx.index.note(this.source.path);
    return note?.kind === "source" ? note.findings : [];
  }

  /** Enable the submit button once a claim and a finding are given. */
  private refreshSubmit(): void {
    const hasFinding = this.findingId !== NEW_FINDING || this.findingText.trim() !== "";
    this.submitButton?.setDisabled(!(this.claim && hasFinding));
  }

  /** Write the finding (if new) and the evidence link, then close. */
  private async submit(): Promise<void> {
    const claimFile = this.claim ? this.app.vault.getFileByPath(this.claim.id) : null;
    if (!claimFile) {
      new Notice("Choose a claim from the list.");
      return;
    }
    const claimLink = wikilinkTo(this.app, claimFile, this.source.path);
    const sourcePath = this.source.path;
    // Assigned inside the callback, which control-flow narrowing does not see.
    let outcome = "added" as "added" | "updated";
    try {
      await this.app.fileManager.processFrontMatter(this.source, (fm: Record<string, unknown>) => {
        let findingId = this.findingId;
        if (findingId === NEW_FINDING) {
          // Read the source as the index would, from the properties about to be written.
          const parsed = parseNote(sourcePath, fm, {
            basename: this.source.basename,
            weights: this.ctx.weights,
          }).note;
          const citekey = parsed?.kind === "source" ? parsed.citekey : this.source.basename;
          const own = new Set(parsed?.kind === "source" ? parsed.findings.map((f) => f.id) : []);
          findingId = newFindingId(
            citekey,
            (id) => own.has(id) || this.ctx.index.findingIds().has(id),
          );
          addFinding(fm, { id: findingId, text: this.findingText.trim(), locator: this.locator });
        }
        outcome = linkEvidence(
          fm,
          {
            finding: findingId,
            claim: claimLink,
            stance: this.stance,
            weight: this.weight,
            note: this.note,
          },
          (existing) =>
            typeof existing === "string" &&
            resolveLink(this.app, existing, sourcePath) === claimFile.path,
        );
      });
    } catch (e) {
      new Notice(e instanceof Error ? e.message : String(e));
      return;
    }
    new Notice(
      outcome === "updated"
        ? `Updated the evidence link to ${claimFile.basename}.`
        : `Added an evidence link to ${claimFile.basename}.`,
    );
    this.close();
  }
}

/**
 * Shorten text for a dropdown option.
 *
 * @param text - The text.
 * @param max - Maximum length in characters, including the ellipsis.
 * @returns The text, cut with "…" when longer than max.
 */
function truncate(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, max - 1) + "…";
}
