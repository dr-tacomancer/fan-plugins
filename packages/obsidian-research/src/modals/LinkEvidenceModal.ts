/**
 * The Link-evidence modal (mockup 5, `docs/implementation-plan.md` §4.3): record a finding of a
 * source, or pick an existing one, and link it to a claim with a stance, weight and note. In edit
 * mode it changes an existing link's stance, weight and note, showing its finding and claim
 * read-only (moving a link means removing it and adding a new one), and can hand off to removing
 * the evidence link. The evidence matrix opens it in add mode with an empty cell's claim already
 * chosen.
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
  updateEvidenceLink,
  type Claim,
  type Finding,
  type ResearchIndex,
  type Stance,
} from "research-core";
import { linksToClaim, wikilinkTo } from "../model/metadataSource";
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

/** An existing evidence link to edit. */
export interface EditedLink {
  /** The finding the link cites; shown read-only. */
  finding: Finding;
  /** The claim the link points to; shown read-only. */
  claim: Claim;
  /** The link's current stance. */
  stance: Stance;
  /** The link's current weight, as written (it may be outside the configured scale). */
  weight: string;
  /** The link's current note; undefined when it has none. */
  note?: string;
  /**
   * Called after the modal closes when the user chooses "Remove link"; it should ask for
   * confirmation before removing. Undefined hides the button.
   */
  onRemove?: () => void;
}

/** The Link-evidence modal for one source note, adding a new link or editing an existing one. */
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
  /** The link being edited; null when adding a new one. */
  private readonly edited: EditedLink | null;

  /**
   * Create the modal; call `open()` to show it.
   *
   * @param app - The Obsidian app.
   * @param ctx - The research index and weight scale.
   * @param source - The source note to write to.
   * @param initial - Starting text for a new finding (the editor's selection or line), or the
   *   existing link to edit.
   * @param claim - When adding a link, the claim chosen to start with (the user can still change
   *   it); ignored when editing.
   */
  constructor(
    app: App,
    private readonly ctx: LinkEvidenceContext,
    private readonly source: TFile,
    initial: string | EditedLink,
    claim?: Claim,
  ) {
    super(app);
    if (typeof initial === "string") {
      this.edited = null;
      this.findingText = initial;
      this.claim = claim ?? null;
      this.weight = ctx.weights[Math.floor((ctx.weights.length - 1) / 2)] ?? "";
    } else {
      this.edited = initial;
      this.findingText = initial.finding.text;
      this.claim = initial.claim;
      this.stance = initial.stance;
      this.weight = initial.weight;
      this.note = initial.note ?? "";
    }
  }

  /** Draw the form. */
  override onOpen(): void {
    this.setTitle(this.edited ? "Edit evidence link" : "Link evidence");
    const el = this.contentEl;
    el.createEl("p", { text: `From ${this.source.basename}`, cls: "fan-muted" });
    if (this.edited) {
      new Setting(el).setName("Finding").setDesc(this.edited.finding.text);
      new Setting(el).setName("Claim").setDesc(claimName(this.edited.claim));
    } else {
      this.drawFindingAndClaim(el);
    }
    new Setting(el)
      .setName("Stance")
      .setDesc("How the finding bears on the claim.")
      .addDropdown((d) => {
        for (const s of STANCES) d.addOption(s, STANCE_LABELS[s]);
        d.setValue(this.stance).onChange((v) => (this.stance = v as Stance));
      });
    new Setting(el).setName("Weight").addDropdown((d) => {
      // Keep a hand-written weight outside the scale as an option, so saving doesn't change it.
      const options = this.ctx.weights.includes(this.weight)
        ? this.ctx.weights
        : [...this.ctx.weights, this.weight];
      for (const w of options) d.addOption(w, w.charAt(0).toUpperCase() + w.slice(1));
      d.setValue(this.weight).onChange((v) => (this.weight = v));
    });
    new Setting(el)
      .setName("Note")
      .addText((t) => t.setValue(this.note).onChange((v) => (this.note = v)));

    const buttons = new Setting(el);
    const onRemove = this.edited?.onRemove;
    if (onRemove) {
      buttons.addButton((b) =>
        b.setButtonText("Remove link").onClick(() => {
          this.close();
          onRemove();
        }),
      );
    }
    buttons
      .addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()))
      .addButton((b) => {
        this.submitButton = b
          .setButtonText(this.edited ? "Save" : "Link evidence")
          .setCta()
          .onClick(() => void (this.edited ? this.submitEdit(this.edited) : this.submit()));
      });
    this.refreshSubmit();
  }

  /**
   * Draw the rows for adding a link: the finding (new or existing) and the claim search.
   *
   * @param el - The modal's content element.
   */
  private drawFindingAndClaim(el: HTMLElement): void {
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
        // setValue doesn't fire onChange, so the starting claim stays picked.
        if (this.claim) s.setValue(claimName(this.claim));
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

  /** Enable the submit button once a claim and a finding are given (always, when editing). */
  private refreshSubmit(): void {
    if (this.edited) {
      this.submitButton?.setDisabled(false);
      return;
    }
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
          linksToClaim(this.app, sourcePath, claimFile.path),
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

  /**
   * Write the edited stance, weight and note onto the existing link, then close.
   *
   * @param edited - The link being edited.
   */
  private async submitEdit(edited: EditedLink): Promise<void> {
    const claimPath = edited.claim.id;
    // Assigned inside the callback, which control-flow narrowing does not see.
    let found = false as boolean;
    try {
      await this.app.fileManager.processFrontMatter(this.source, (fm: Record<string, unknown>) => {
        found = updateEvidenceLink(
          fm,
          {
            finding: edited.finding.id,
            claim: claimPath,
            stance: this.stance,
            weight: this.weight,
            note: this.note,
          },
          linksToClaim(this.app, this.source.path, claimPath),
        );
      });
    } catch (e) {
      new Notice(e instanceof Error ? e.message : String(e));
      return;
    }
    new Notice(
      found
        ? `Updated the evidence link to ${claimName(edited.claim)}.`
        : "This evidence link no longer exists.",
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
