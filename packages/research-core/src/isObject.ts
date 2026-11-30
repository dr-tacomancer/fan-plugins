/**
 * Shared type guard for plain objects, used when reading note properties of any shape.
 */

/**
 * Whether a value is a plain (non-array) object.
 *
 * @param value - Any value.
 * @returns True for objects other than arrays and null.
 */
export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
