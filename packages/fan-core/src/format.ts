/**
 * The FAN formatter: prints a parsed document as canonical FAN text.
 *
 * @remarks
 * Canonical layout: keyphrase chunks flush left, other chunks indented, continuation lines joined,
 * and one blank line before each argument (together with the comment lines directly above it).
 * Chunks, labels, keyphrase text and comments are printed exactly as written, so formatting
 * never changes what the text says, even when it is invalid.
 */
import type { FanDocument } from "./ast";

/** Options for {@link format}. */
export interface FormatOptions {
  /** The indentation for chunks under a keyphrase. Defaults to four spaces. */
  indent?: string;
}

/** One printable line-starting item, in source order. */
interface Item {
  /** A keyphrase chunk, another chunk, or a comment on its own line. */
  kind: "heading" | "chunk" | "comment";
  /** The item's start offset in the source, for ordering. */
  start: number;
  /** The text to print, without indentation or trailing comment. */
  text: string;
  /** True for a `believing` heading, which opens an argument. */
  believing?: boolean;
}

/**
 * Print a document as canonical FAN text.
 *
 * @param doc - A document from `parse`.
 * @param options - Layout options.
 * @returns The formatted text, ending in a newline (or empty for an empty document).
 *
 * @example
 * ```ts
 * format(parse("believing\nSocrates is mortal")); // "believing\n    Socrates is mortal\n"
 * ```
 */
export function format(doc: FanDocument, options: FormatOptions = {}): string {
  const indent = options.indent ?? "    ";
  const items: Item[] = [];
  for (const block of doc.blocks) {
    if (block.heading) {
      items.push({
        kind: "heading",
        start: block.heading.span.start,
        text: block.heading.text,
        believing: block.heading.kind === "believing",
      });
    }
    for (const chunk of block.chunks) {
      items.push({ kind: "chunk", start: chunk.span.start, text: chunk.source });
    }
  }
  for (const comment of doc.comments) {
    if (!comment.trailing) {
      items.push({ kind: "comment", start: comment.span.start, text: `%${comment.text}` });
    }
  }
  items.sort((a, b) => a.start - b.start);

  // A trailing comment belongs to the last heading or chunk that starts before it.
  const trailing = new Map<number, string>();
  const starts = items.filter((i) => i.kind !== "comment").map((i) => i.start);
  for (const comment of doc.comments) {
    if (!comment.trailing) continue;
    const owner = starts.filter((s) => s < comment.span.start).at(-1);
    if (owner !== undefined) trailing.set(owner, `${trailing.get(owner) ?? ""} %${comment.text}`);
  }

  const lines: string[] = [];
  items.forEach((item, i) => {
    const previous = items[i - 1];
    const next = items.slice(i + 1).find((n) => n.kind !== "comment");
    const opensArgument =
      (item.kind === "heading" && item.believing && previous?.kind !== "comment") ||
      (item.kind === "comment" && previous?.kind !== "comment" && next?.believing === true);
    if (opensArgument && lines.length > 0) lines.push("");

    const pad =
      item.kind === "chunk" || (item.kind === "comment" && next?.kind === "chunk") ? indent : "";
    lines.push(pad + item.text + (trailing.get(item.start) ?? ""));
  });
  return lines.length > 0 ? `${lines.join("\n")}\n` : "";
}
