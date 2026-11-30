/**
 * Placeholder filling for note templates (`docs/implementation-plan.md` §4.1).
 *
 * @remarks
 * Only the filling is shared; the template text itself encodes a host's property syntax (YAML
 * frontmatter in Obsidian) and lives in the host. Placeholders are plain `{{name}}`, with no
 * Templater dependency.
 */

/**
 * Replace each `{{name}}` whose name has a value; leave every other `{{…}}` as written.
 *
 * @param text - The template text.
 * @param values - Placeholder values by name, such as `title`, `date`, `claim`.
 * @returns The filled text. Values are inserted literally and are not filled in again.
 *
 * @example
 * ```ts
 * fillPlaceholders("# {{title}}", { title: "Q-03" }); // "# Q-03"
 * ```
 */
export function fillPlaceholders(text: string, values: Readonly<Record<string, string>>): string {
  return text.replace(/\{\{([A-Za-z0-9_-]+)\}\}/g, (whole, name: string) =>
    Object.hasOwn(values, name) ? values[name]! : whole,
  );
}

/**
 * Format a date as `YYYY-MM-DD` in local time, the value of `{{date}}`.
 *
 * @param date - The date.
 * @returns The date's local calendar day.
 */
export function isoDate(date: Date): string {
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
