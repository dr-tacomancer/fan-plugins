/**
 * A locale-independent string comparison shared by the index and the analysis functions, so
 * every derived list has the same stable order.
 */

/**
 * Compare two strings by code unit, for a stable order independent of locale.
 *
 * @param a - First string.
 * @param b - Second string.
 * @returns Negative, zero or positive.
 */
export function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
