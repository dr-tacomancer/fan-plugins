/**
 * Reading-view rendering of `fan` code blocks (`docs/implementation-plan.md` §5.3).
 *
 * @remarks
 * Thin glue: `fan-core`'s render model decides what each piece of text is, and this module
 * paints it with Obsidian's DOM helpers. Finding labels the research index knows link to their
 * source notes.
 */
import { checkAtomic, hasErrors, parse, renderLines, summarize } from "fan-core";
import type { NoteResearch } from "./noteDiagnostics";
import { tokenClasses } from "./tokenClasses";

/** What the renderer needs to know about the note the block is in. */
export interface FanBlockOptions {
  /** True when the note has `type: argument`, so `FAN-atomic` applies. */
  isArgumentNote: boolean;
  /** For an argument note's argument block: its inherited scope and the index's checks. */
  research?: NoteResearch;
  /** The source note of a finding id; undefined for an unknown finding. Optional. */
  findingSource?: (id: string) => string | undefined;
  /** Opens a note by path; called when a linked finding label is clicked. Optional. */
  openNote?: (path: string) => void;
}

/**
 * Render a `fan` code block for the reading view, with a validation footer.
 *
 * @remarks
 * Invalid FAN is shown as written; the footer then counts its errors. In an argument note the
 * footer also counts `FAN-atomic` warnings, though only within this block: Obsidian hands the
 * processor one block at a time, so a second argument in another block of the same note is
 * reported in the editor and the FAN panel but not here (a known limit, plan §3.3).
 *
 * @param source - The code block's body.
 * @param el - The container Obsidian provides; children are appended to it.
 * @param options - What the host knows about the note, from the metadata cache.
 *
 * @example
 * ```ts
 * this.registerMarkdownCodeBlockProcessor("fan", (source, el) =>
 *   renderFanBlock(source, el, { isArgumentNote: false }),
 * );
 * ```
 */
export function renderFanBlock(source: string, el: HTMLElement, options: FanBlockOptions): void {
  const { research } = options;
  const doc = research
    ? parse(source, {
        externalLabels: research.scope.labels,
        externalBindings: research.scope.bindings,
      })
    : parse(source);
  const atomic = options.isArgumentNote ? (checkAtomic([doc])[0] ?? []) : [];
  const diagnostics = [...doc.diagnostics, ...atomic, ...(research?.check(doc) ?? [])];

  const root = el.createDiv({ cls: "fan-reading" });
  const body = root.createDiv({ cls: "fan-reading-body" });
  for (const line of renderLines(doc)) {
    const lineEl = body.createDiv({ cls: "fan-line" });
    for (const segment of line.segments) {
      const classes = tokenClasses(segment.kind, segment.keyphrase);
      const source =
        segment.kind === "finding-label"
          ? options.findingSource?.(segment.text.replace(/^\{\s*|\s*\}$/g, ""))
          : undefined;
      if (classes.length === 0) {
        lineEl.appendText(segment.text);
      } else if (source !== undefined && options.openNote) {
        const open = options.openNote;
        const link = lineEl.createEl("a", {
          cls: [...classes, "fan-finding-link"],
          text: segment.text,
        });
        link.addEventListener("click", (e) => {
          e.preventDefault();
          open(source);
        });
      } else {
        lineEl.createSpan({ cls: classes, text: segment.text });
      }
    }
  }
  root.createDiv({
    cls: hasErrors(diagnostics) ? ["fan-footer", "fan-footer-invalid"] : "fan-footer",
    text: summarize(diagnostics, doc.arguments.length),
  });
}
