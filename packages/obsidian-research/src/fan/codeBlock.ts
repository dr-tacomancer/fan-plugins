/**
 * Reading-view rendering of `fan` code blocks (`docs/implementation-plan.md` §5.3).
 *
 * @remarks
 * Thin glue: `fan-core`'s render model decides what each piece of text is, and this module
 * paints it with Obsidian's DOM helpers. Finding labels are shown as chips but not yet linked to
 * their sources; that needs the research index (M5).
 */
import type { MarkdownPostProcessorContext } from "obsidian";
import { checkAtomic, hasErrors, parse, renderLines, summarize } from "fan-core";
import { isArgumentFrontmatter } from "./noteType";
import { tokenClasses } from "./tokenClasses";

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
 * @param ctx - The post-processor context, used for the note's frontmatter.
 *
 * @example
 * ```ts
 * this.registerMarkdownCodeBlockProcessor("fan", renderFanBlock);
 * ```
 */
export function renderFanBlock(
  source: string,
  el: HTMLElement,
  ctx: MarkdownPostProcessorContext,
): void {
  const doc = parse(source);
  const frontmatter: unknown = ctx.frontmatter;
  const atomic = isArgumentFrontmatter(frontmatter) ? (checkAtomic([doc])[0] ?? []) : [];
  const diagnostics = [...doc.diagnostics, ...atomic];

  const root = el.createDiv({ cls: "fan-reading" });
  const body = root.createDiv({ cls: "fan-reading-body" });
  for (const line of renderLines(doc)) {
    const lineEl = body.createDiv({ cls: "fan-line" });
    for (const segment of line.segments) {
      const classes = tokenClasses(segment.kind, segment.keyphrase);
      if (classes.length === 0) lineEl.appendText(segment.text);
      else lineEl.createSpan({ cls: classes, text: segment.text });
    }
  }
  root.createDiv({
    cls: hasErrors(diagnostics) ? ["fan-footer", "fan-footer-invalid"] : "fan-footer",
    text: summarize(diagnostics, doc.arguments.length),
  });
}
