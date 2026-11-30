/**
 * CSS classes for FAN tokens, shared by the editor highlighting and the reading view so both
 * are styled by the same rules in `styles.css`.
 */
import type { KeyphraseKind, TokenKind } from "fan-core";

/**
 * The CSS classes for a token or render segment.
 *
 * @param kind - The token kind; undefined for plain text.
 * @param keyphrase - For keyphrases, the kind of block they open.
 * @returns Classes such as `["fan-kp", "fan-kp-unless"]` or `["fan-label"]`; empty for plain text.
 */
export function tokenClasses(kind: TokenKind | undefined, keyphrase?: KeyphraseKind): string[] {
  if (kind === undefined) return [];
  if (kind === "keyphrase") return ["fan-kp", `fan-kp-${keyphrase ?? ""}`];
  return [`fan-${kind}`];
}
