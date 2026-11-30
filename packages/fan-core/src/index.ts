/**
 * Public entry point of `fan-core`, the FAN 2023 language package.
 *
 * @packageDocumentation
 * @remarks
 * Pure TypeScript with no runtime dependencies: every function takes text in and returns data
 * out. `parse` lexes, parses and validates FAN text; `format` prints it canonically;
 * `buildGraph` links arguments into trees with premise and defeater status and review items.
 * See `docs/implementation-plan.md` §3.
 */

export type * from "./ast";
export { format, type FormatOptions } from "./format";
export {
  buildGraph,
  reviewItems,
  type ArgumentNode,
  type ArgumentSummary,
  type DefeaterNode,
  type DefeaterStatus,
  type GraphOptions,
  type LinkedChild,
  type PremiseNode,
  type PremiseStatus,
  type ReviewItem,
  type TreeTotals,
} from "./graph";
export {
  labelKey,
  lex,
  markedTerms,
  matchKeyphrase,
  normalizeTerm,
  splitBinding,
  splitLabel,
  type KeyphraseMatch,
  type LabelSplit,
  type LexedChunk,
  type LexResult,
  type MarkedTerm,
} from "./lexer";
export { parse } from "./parser";
export { validate, type ValidateOptions } from "./validate";
