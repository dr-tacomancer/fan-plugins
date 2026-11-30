/**
 * Public entry point of `fan-core`, the FAN 2023 language package.
 *
 * @packageDocumentation
 * @remarks
 * Pure TypeScript with no runtime dependencies: every function takes text in and returns data
 * out. `parse` lexes, parses and validates FAN text; `format` prints it canonically;
 * `buildGraph` links arguments into trees with premise and defeater status and review items.
 * The presentation helpers (`tokens`, `renderLines`, `summarize`, `wrapTermFix`, `checkAtomic`)
 * hold everything an editor host needs that doesn't depend on the host, so another editor (such
 * as a Logseq plugin) can reuse them. See `docs/implementation-plan.md` §3.
 */

export type * from "./ast";
export { checkAtomic } from "./atomic";
export {
  applyEdit,
  insertDefeater,
  insertPremise,
  relabel,
  replaceChunkText,
  splitArgument,
  type Insertion,
  type LabelSite,
  type Split,
} from "./builder";
export { wrapTermFix, type TextEdit } from "./fixes";
export { format, type FormatOptions } from "./format";
export {
  addressesLabel,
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
  isFindingLabelDefault,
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
export { renderLines, type RenderLine, type Segment } from "./render";
export { hasErrors, summarize } from "./summary";
export { tokens, type Token, type TokenKind, type TokenOptions } from "./tokens";
export { validate, type ValidateOptions } from "./validate";
