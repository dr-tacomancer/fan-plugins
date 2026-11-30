/**
 * The one-argument-per-note check behind `FAN-atomic` (ADR-0001).
 *
 * @remarks
 * Which text has to hold a single argument is the host's decision: the Obsidian plugin applies
 * it to the `fan` blocks of an argument note. This module only counts.
 */
import type { Diagnostic, FanDocument } from "./ast";

/**
 * Warn on every argument after the first across a group of documents that should hold one
 * argument between them.
 *
 * @param docs - The documents, in order (for example each `fan` block of one note).
 * @returns One diagnostic list per document, in the same order; spans are into that document's
 *   text and point at the extra argument's `believing`.
 *
 * @example
 * ```ts
 * checkAtomic([parse(blockA), parse(blockB)]); // [[], [warning at blockB's believing]]
 * ```
 */
export function checkAtomic(docs: readonly FanDocument[]): Diagnostic[][] {
  let seen = 0;
  return docs.map((doc) =>
    doc.arguments.flatMap((argument) => {
      seen += 1;
      if (seen === 1) return [];
      const heading = argument.blocks[0]?.heading;
      return [
        {
          code: "FAN-atomic",
          severity: "warning",
          message:
            "An argument note holds one argument (ADR-0001); move this one into a child note.",
          span: heading ? { ...heading.span } : { ...argument.span },
        } satisfies Diagnostic,
      ];
    }),
  );
}
