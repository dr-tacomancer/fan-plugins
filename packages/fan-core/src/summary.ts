/**
 * A one-line validation summary for footers and panels, such as
 * "FAN 2023 · syntax valid · 1 warning · 3 arguments".
 */
import type { Diagnostic, Severity } from "./ast";

/** Singular and plural nouns for each severity, in the order the summary lists them. */
const NOUNS: readonly [Severity, string, string][] = [
  ["error", "error", "errors"],
  ["warning", "warning", "warnings"],
  ["hint", "hint", "hints"],
];

/**
 * Count a noun, choosing the singular for exactly one.
 *
 * @param n - The count.
 * @param one - The singular noun.
 * @param many - The plural noun.
 * @returns Text such as "1 warning" or "3 arguments".
 */
function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * Whether any diagnostic is an error, which makes the FAN text invalid.
 *
 * @param diagnostics - The diagnostics to check (only their severity is read).
 * @returns True when at least one has severity `error`.
 */
export function hasErrors(diagnostics: readonly Pick<Diagnostic, "severity">[]): boolean {
  return diagnostics.some((d) => d.severity === "error");
}

/**
 * Summarise diagnostics in one line.
 *
 * @remarks
 * "syntax valid" appears only when there are no errors. Severities with no diagnostics are left
 * out; the argument count is always shown.
 *
 * @param diagnostics - The diagnostics to count (only their severity is read).
 * @param argumentCount - How many arguments the text holds. Must be \>= 0.
 * @returns The summary line.
 *
 * @example
 * ```ts
 * summarize(doc.diagnostics, doc.arguments.length); // "FAN 2023 · syntax valid · 1 argument"
 * ```
 */
export function summarize(
  diagnostics: readonly Pick<Diagnostic, "severity">[],
  argumentCount: number,
): string {
  const parts = ["FAN 2023"];
  if (!hasErrors(diagnostics)) parts.push("syntax valid");
  for (const [severity, one, many] of NOUNS) {
    const n = diagnostics.filter((d) => d.severity === severity).length;
    if (n > 0) parts.push(count(n, one, many));
  }
  parts.push(count(argumentCount, "argument", "arguments"));
  return parts.join(" · ");
}
