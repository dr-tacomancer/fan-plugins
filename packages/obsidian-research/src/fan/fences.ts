/**
 * Locate `fan` code blocks in a Markdown note, following CommonMark's fenced-code rules.
 *
 * @remarks
 * Pure text in, offsets out, so the editor extension, the FAN panel and tests share one scanner.
 * Fences inside blockquotes or list items are not recognised in v1.
 */

/** The body of one `fan` code block. */
export interface FanFence {
  /** Offset of the first character of the body: the start of the line after the opening fence. */
  from: number;
  /** Offset just past the body: before the newline that precedes the closing fence. */
  to: number;
  /** The body text, equal to `markdown.slice(from, to)`. */
  text: string;
}

/** A fence that has been opened and not yet closed. */
interface OpenFence {
  /** The opening run of backticks or tildes. */
  marker: string;
  /** True when the info string is `fan`. */
  isFan: boolean;
  /** Offset where the body starts. */
  bodyFrom: number;
}

/** An opening fence: up to 3 spaces, 3+ backticks or tildes, then the info string. */
const OPENING = /^ {0,3}(`{3,}|~{3,})(.*)$/;

/**
 * Find the bodies of all `fan` code blocks in a note.
 *
 * @remarks
 * The info string's first word must be exactly `fan`, matching how Obsidian picks a code-block
 * processor. A fence closes on a line of the same character, at least as long as the opening,
 * indented by at most 3 spaces and followed only by whitespace; an unclosed fence runs to the end
 * of the note. Other fenced blocks are tracked too, so a `fan` fence shown inside one (for example
 * in a Markdown example) is ignored.
 *
 * @param markdown - The note's full text.
 * @returns The fences in order.
 *
 * @example
 * ```ts
 * findFanFences("```fan\nbelieving\n```"); // [{ from: 7, to: 16, text: "believing" }]
 * ```
 */
export function findFanFences(markdown: string): FanFence[] {
  const found: FanFence[] = [];
  let open: OpenFence | undefined;
  let lineStart = 0;
  for (const line of markdown.split("\n")) {
    const nextLine = lineStart + line.length + 1;
    const body = line.endsWith("\r") ? line.slice(0, -1) : line;
    if (open === undefined) {
      const m = OPENING.exec(body);
      const marker = m?.[1];
      const info = (m?.[2] ?? "").trim();
      // CommonMark: a backtick fence's info string may not contain a backtick.
      if (marker !== undefined && !(marker.startsWith("`") && info.includes("`"))) {
        const bodyFrom = Math.min(nextLine, markdown.length);
        open = { marker, isFan: info.split(/\s+/)[0] === "fan", bodyFrom };
      }
    } else if (isClosing(body, open.marker)) {
      if (open.isFan) {
        const to = Math.max(open.bodyFrom, lineStart - 1);
        found.push({ from: open.bodyFrom, to, text: markdown.slice(open.bodyFrom, to) });
      }
      open = undefined;
    }
    lineStart = nextLine;
  }
  if (open?.isFan) {
    found.push({ from: open.bodyFrom, to: markdown.length, text: markdown.slice(open.bodyFrom) });
  }
  return found;
}

/**
 * Whether a line closes a fence opened with `marker`.
 *
 * @param line - The line, without its line ending.
 * @param marker - The opening fence's run of backticks or tildes.
 * @returns True for up to 3 spaces, at least as many of the same character, then only whitespace.
 */
function isClosing(line: string, marker: string): boolean {
  const m = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(line);
  const run = m?.[1];
  return run !== undefined && run[0] === marker[0] && run.length >= marker.length;
}

/**
 * The body of a note's first `fan` block: an argument note's argument (ADR-0001).
 *
 * @param markdown - The note's full text.
 * @returns The body, or undefined when the note has no `fan` block.
 */
export function firstFanText(markdown: string): string | undefined {
  return findFanFences(markdown)[0]?.text;
}
