/**
 * Put a draft argument's FAN into a new note's Markdown, and insert premises and defeaters into
 * an argument note (`docs/implementation-plan.md` §4.2, §5.3).
 *
 * @remarks
 * A new argument note starts from the argument template (built-in or the user's), which may hold
 * a `fan` block of its own; the draft's FAN replaces that block's body. Free of `obsidian`, so it
 * is unit-tested; the note's properties are written separately with `processFrontMatter`.
 */
import { insertDefeater, insertPremise, parse, type TextEdit } from "fan-core";
import { findFanFences } from "../fan/fences";

/**
 * Replace the body of a note's first `fan` block, or append a `fan` block when it has none.
 *
 * @param markdown - The note's text.
 * @param fan - The FAN body, ending in a newline.
 * @returns The new text.
 *
 * @example
 * ```ts
 * withFanBody("# T\n", "believing\n    {P2}\n"); // "# T\n\n```fan\nbelieving\n    {P2}\n```\n"
 * ```
 */
export function withFanBody(markdown: string, fan: string): string {
  const fence = findFanFences(markdown)[0];
  if (!fence) {
    const base = markdown.endsWith("\n") ? markdown : `${markdown}\n`;
    return `${base}\n\`\`\`fan\n${fan}\`\`\`\n`;
  }
  // The body ends before the newline that precedes the closing fence; an empty body has none.
  const to = fence.to === fence.from ? fence.to : fence.to + 1;
  return markdown.slice(0, fence.from) + fan + markdown.slice(to);
}

/**
 * The edit that adds a premise or defeater to a note's first `fan` block (its argument).
 *
 * @param markdown - The note's text.
 * @param kind - Whether to add a premise or a defeater.
 * @param text - The chunk's text, without a label.
 * @param label - The label to write (such as a finding id); defaults to the next free `P<n>` or
 *   `D<n>`.
 * @returns The edit in note offsets, or undefined when the note has no `fan` block, the block
 *   holds no argument, or (for a premise) the argument has no premise block.
 */
export function noteInsertEdit(
  markdown: string,
  kind: "premise" | "defeater",
  text: string,
  label?: string,
): TextEdit | undefined {
  const fence = findFanFences(markdown)[0];
  if (!fence) return undefined;
  const doc = parse(fence.text);
  const insertion = (kind === "premise" ? insertPremise : insertDefeater)(doc, text, label);
  if (!insertion) return undefined;
  const { edit } = insertion;
  return { from: fence.from + edit.from, to: fence.from + edit.to, insert: edit.insert };
}
