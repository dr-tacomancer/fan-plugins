/**
 * The FAN parser: turns lexed chunks into blocks and arguments (Rules 4 and 6).
 *
 * @remarks
 * The parser never fails. Invalid structure is kept as written in {@link FanDocument.blocks} and
 * reported by the validator, so the formatter and editor can always work with the result.
 */
import type {
  Argument,
  Binding,
  Block,
  Chunk,
  Comment,
  FanDocument,
  Heading,
  Reasoning,
  Span,
} from "./ast";
import {
  lex,
  markedTerms,
  matchKeyphrase,
  splitBinding,
  splitLabel,
  type LexedChunk,
} from "./lexer";
import { validate, type ValidateOptions } from "./validate";

/**
 * Parse FAN text into a document and validate it.
 *
 * @param text - FAN text, for example the body of a `fan` code block.
 * @param options - Context for validation (external labels and bindings, finding labels).
 * @returns The parsed document; `diagnostics` holds the validator's findings.
 *
 * @example
 * ```ts
 * const doc = parse("Believing\n  Socrates is mortal\nis required by these premises\n  ...");
 * doc.arguments[0]?.conclusion?.text; // "Socrates is mortal"
 * ```
 */
export function parse(text: string, options: ValidateOptions = {}): FanDocument {
  const { chunks, comments } = lex(text);
  const blocks = toBlocks(chunks);
  const firstArgument = blocks.findIndex((b) => b.heading?.kind === "believing");
  const leading = firstArgument < 0 ? blocks : blocks.slice(0, firstArgument);

  const groups: Block[][] = [];
  if (firstArgument >= 0) {
    for (const block of blocks.slice(firstArgument)) {
      if (block.heading?.kind === "believing") groups.push([block]);
      else groups.at(-1)?.push(block);
    }
  }
  const items = itemStarts(blocks);
  const args = groups.map((g) => toArgument(g, comments, items));

  const doc: FanDocument = {
    text,
    blocks,
    comments,
    leadingBindings: leading.filter((b) => b.heading?.kind === "with").flatMap(toBindings),
    arguments: args,
    diagnostics: [],
  };
  doc.diagnostics = validate(doc, options);
  return doc;
}

/**
 * Group chunks into blocks: each keyphrase chunk opens a block; other chunks join the open one.
 *
 * @param chunks - Lexed chunks in order.
 * @returns The blocks in order.
 */
function toBlocks(chunks: readonly LexedChunk[]): Block[] {
  const blocks: Block[] = [];
  for (const lexed of chunks) {
    const match = matchKeyphrase(lexed.text);
    if (match) {
      const heading: Heading = { kind: match.kind, text: lexed.text, span: lexed.span };
      if (match.strength !== undefined) heading.strength = match.strength;
      blocks.push({ heading, chunks: [], span: { ...lexed.span } });
      continue;
    }
    const chunk = toChunk(lexed);
    const open = blocks.at(-1);
    if (open) {
      open.chunks.push(chunk);
      open.span.end = chunk.span.end;
    } else {
      blocks.push({ chunks: [chunk], span: { ...chunk.span } });
    }
  }
  return blocks;
}

/**
 * Interpret a lexed non-keyphrase chunk: label, reference and marked terms.
 *
 * @param lexed - The lexed chunk.
 * @returns The chunk.
 */
function toChunk(lexed: LexedChunk): Chunk {
  const split = splitLabel(lexed.text);
  const chunk: Chunk = {
    text: split.text,
    source: lexed.text,
    terms: [...new Set(markedTerms(split.text).map((t) => t.term))],
    span: lexed.span,
  };
  if (split.label !== undefined) chunk.label = split.label;
  if (split.ref !== undefined) chunk.ref = split.ref;
  return chunk;
}

/**
 * Read the bindings of a binding block, skipping chunks with no colon (the validator reports
 * those).
 *
 * @param block - A `with` block.
 * @returns One binding per well-formed chunk.
 */
function toBindings(block: Block): Binding[] {
  const bindings: Binding[] = [];
  for (const chunk of block.chunks) {
    const split = splitBinding(chunk.text);
    if (split) bindings.push({ ...split, span: chunk.span });
  }
  return bindings;
}

/**
 * The start offsets of every heading and chunk, used to decide which comments belong to which
 * argument.
 *
 * @param blocks - All blocks in order.
 * @returns Sorted start offsets.
 */
function itemStarts(blocks: readonly Block[]): number[] {
  return blocks.flatMap((b) => [
    ...(b.heading ? [b.heading.span.start] : []),
    ...b.chunks.map((c) => c.span.start),
  ]);
}

/**
 * Build an argument from its blocks.
 *
 * @param blocks - The argument's blocks; the first is its conclusion block.
 * @param comments - Every comment in the document.
 * @param items - Start offsets of every heading and chunk in the document, sorted.
 * @returns The argument.
 */
function toArgument(
  blocks: readonly Block[],
  comments: readonly Comment[],
  items: readonly number[],
): Argument {
  const first = blocks[0];
  const last = blocks.at(-1);
  const span: Span = { start: first?.span.start ?? 0, end: last?.span.end ?? 0 };

  let reasoning: Reasoning | undefined;
  let premises: Chunk[] = [];
  const rest = blocks.slice(1);
  const reasoningIndex = rest.findIndex(
    (b) => b.heading?.kind === "explicit-reasoning" || b.heading?.kind === "implicit-reasoning",
  );
  const reasoningBlock = rest[reasoningIndex];
  const strength = reasoningBlock?.heading?.strength ?? "justified";
  if (reasoningBlock?.heading?.kind === "implicit-reasoning") {
    reasoning = { kind: "implicit", strength };
    premises = reasoningBlock.chunks;
  } else if (reasoningBlock) {
    const text = reasoningBlock.chunks[0];
    reasoning = text ? { kind: "explicit", strength, text } : { kind: "explicit", strength };
    const premiseBlock = rest.slice(reasoningIndex + 1).find((b) => b.heading?.kind === "premises");
    premises = premiseBlock?.chunks ?? [];
  }

  // An argument owns the comment lines inside it and those directly above its `believing` (no
  // heading or chunk in between), which is where the builder puts `% addresses {D1}`. Comment
  // lines after its last chunk introduce the next argument, unless this is the last one.
  const previousItem = items.filter((s) => s < span.start).at(-1) ?? -1;
  const nextItem = items.find((s) => s >= span.end) ?? Infinity;
  const owned = comments.filter((c) => {
    const at = c.span.start;
    if (c.trailing) return at >= span.start && at < nextItem;
    return (at > previousItem && at < span.end) || (at >= span.end && nextItem === Infinity);
  });

  const argument: Argument = {
    premises,
    bindings: blocks.filter((b) => b.heading?.kind === "with").flatMap(toBindings),
    defeaters: blocks.filter((b) => b.heading?.kind === "unless").flatMap((b) => b.chunks),
    comments: owned,
    blocks: [...blocks],
    span,
  };
  const conclusion = first?.chunks[0];
  if (conclusion) argument.conclusion = conclusion;
  if (reasoning) argument.reasoning = reasoning;
  return argument;
}
