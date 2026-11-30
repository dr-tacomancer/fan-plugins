/**
 * Generate finding ids (`docs/implementation-plan.md` §4.3, ADR-0002).
 *
 * @remarks
 * An id is `f-<citekey>-<suffix>` with a random 4-character base-36 suffix. A random suffix
 * needs no stored counter, so an id can't come back after a deletion; the caller checks it
 * against every finding id in the vault.
 */

/** Options for {@link newFindingId}. */
export interface FindingIdOptions {
  /** A `Math.random` stand-in returning values in [0, 1); defaults to `Math.random`. */
  random?: () => number;
}

/**
 * Why a citekey can't be used in finding ids, if it can't.
 *
 * @remarks
 * A finding id is used as a FAN label (`{f-…}`, Rule 7), so its citekey must be non-empty and
 * free of whitespace and braces.
 *
 * @param citekey - The citekey.
 * @returns A sentence for display, or null when the citekey is fine.
 */
export function citekeyProblem(citekey: string): string | null {
  return citekey === "" || /[\s{}]/.test(citekey)
    ? `The citekey "${citekey}" can't be used in finding ids: it must be non-empty, without spaces or braces.`
    : null;
}

/** Characters of the suffix: base 36, lowercase. */
const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";
/** Suffix length. 36⁴ ≈ 1.7 million ids per citekey. */
const SUFFIX_LENGTH = 4;
/** Draws before giving up; only reachable when nearly every id is taken or random is broken. */
const MAX_ATTEMPTS = 20;

/**
 * Make a new finding id for a source, different from every id already taken.
 *
 * @remarks
 * The citekey is used exactly as written (case kept). It must not contain whitespace or braces,
 * because the id is used as a FAN label (`{f-…}`, Rule 7).
 *
 * @param citekey - The source's citekey.
 * @param taken - The ids already in use, as a set or a predicate.
 * @param options - An optional random source, for tests.
 * @returns A new id such as `f-lee2025-k3x9`.
 * @throws Error If the citekey is empty or contains whitespace or braces, or if 20 draws in a
 *   row are all taken.
 *
 * @example
 * ```ts
 * const id = newFindingId("lee2025", new Set(["f-lee2025-k3x9"]));
 * ```
 */
export function newFindingId(
  citekey: string,
  taken: ReadonlySet<string> | ((id: string) => boolean),
  options: FindingIdOptions = {},
): string {
  const problem = citekeyProblem(citekey);
  if (problem) throw new Error(problem);
  const random = options.random ?? Math.random;
  const isTaken = typeof taken === "function" ? taken : (id: string) => taken.has(id);
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    let suffix = "";
    for (let i = 0; i < SUFFIX_LENGTH; i++) {
      suffix += ALPHABET[Math.floor(random() * ALPHABET.length)] ?? "0";
    }
    const id = `f-${citekey}-${suffix}`;
    if (!isTaken(id)) return id;
  }
  throw new Error(`No free finding id for "${citekey}" after ${MAX_ATTEMPTS} attempts.`);
}
