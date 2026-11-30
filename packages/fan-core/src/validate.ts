/**
 * The FAN validator: checks the syntax rules (4–7, E) and label references, and returns
 * diagnostics with stable codes (`docs/implementation-plan.md` §3.3).
 *
 * @remarks
 * Semantic Rules A–D are not checked here; `graph.ts` turns them into review items. Rule 5 is
 * applied with the common sense the TM asks for: its findings are warnings, not errors.
 */
import type { Argument, Binding, Block, Chunk, Diagnostic, FanDocument, Span } from "./ast";
import {
  isFindingLabelDefault,
  labelKey,
  markedTerms,
  normalizeTerm,
  splitBinding,
  splitLabel,
} from "./lexer";

/** Context the validator can't get from the text alone. */
export interface ValidateOptions {
  /**
   * Whether a label is a finding label, which may appear any number of times. Defaults to
   * labels starting with `f-` (ADR-0002).
   */
  isFindingLabel?: (label: string) => boolean;
  /** Labels defined outside this text, such as a parent argument's, that references may use. */
  externalLabels?: Iterable<string>;
  /**
   * Bindings made outside this text, such as in parent arguments. They count for Rule 5 and are
   * checked against this text's bindings for Rule E.
   */
  externalBindings?: Iterable<Pick<Binding, "term" | "value">>;
}

/** Human names of block kinds, for messages. */
const BLOCK_NAMES = {
  believing: "`believing`",
  "explicit-reasoning": "explicit reasoning (`is … by applying`)",
  "implicit-reasoning": "implicit reasoning (`is … by these premises`)",
  premises: "`to these premises`",
  with: "a binding block (`with`)",
  unless: "a defeater block (`unless`)",
  end: "`end`",
} as const;

/**
 * Check a parsed document against FAN's syntax rules.
 *
 * @remarks
 * Codes: `FAN-4a`–`FAN-4e` (block contents), `FAN-5` (bound terms, warnings), `FAN-6` (block
 * order and text outside any block), `FAN-7` (misplaced or empty labels), `FAN-E` (conflicting
 * bindings) and `FAN-ref` (unknown references and duplicate labels). Diagnostics are sorted by
 * position.
 *
 * @param doc - A document from `parse`.
 * @param options - Context from outside the text.
 * @returns The diagnostics, possibly empty.
 *
 * @example
 * ```ts
 * // Re-check a child note's argument against labels and bindings from its parents.
 * const diagnostics = validate(parse(childText), { externalLabels: ["P1", "P2"] });
 * ```
 */
export function validate(doc: FanDocument, options: ValidateOptions = {}): Diagnostic[] {
  const out: Diagnostic[] = [];
  checkLeadingBlocks(doc, out);
  for (const argument of doc.arguments) checkArgument(argument, out);
  for (const block of doc.blocks) checkBlockContents(block, out);
  checkLabels(doc, options, out);
  checkBindings(doc, options, out);
  return out.sort((a, b) => a.span.start - b.span.start || a.span.end - b.span.end);
}

/**
 * Report blocks before the first argument other than bindings (Rule 6), and a document with no
 * argument at all.
 *
 * @param doc - The document.
 * @param out - Diagnostics to append to.
 */
function checkLeadingBlocks(doc: FanDocument, out: Diagnostic[]): void {
  let stray = false;
  for (const block of doc.blocks) {
    const kind = block.heading?.kind;
    if (kind === "believing") break;
    if (kind === undefined) {
      stray = true;
      out.push(
        error(
          "FAN-6",
          "This text is outside any block; start the argument with `believing`.",
          block.span,
        ),
      );
    } else if (kind === "end") {
      reportTextAfterEnd(block, out);
    } else if (kind !== "with") {
      stray = true;
      out.push(
        error(
          "FAN-6",
          `${capitalize(BLOCK_NAMES[kind])} must come after a \`believing\` block.`,
          block.heading!.span,
        ),
      );
    }
  }
  const hasChunks = doc.blocks.some((b) => b.chunks.length > 0 || b.heading?.kind !== "end");
  if (doc.arguments.length === 0 && hasChunks && !stray) {
    const first = doc.blocks[0]!;
    out.push(
      error("FAN-6", "There is no argument here: an argument starts with `believing`.", first.span),
    );
  }
}

/**
 * Check one argument's block sequence (Rules 4.a, 4.b and 6).
 *
 * @param argument - The argument.
 * @param out - Diagnostics to append to.
 */
function checkArgument(argument: Argument, out: Diagnostic[]): void {
  const [conclusionBlock, ...rest] = argument.blocks;
  if (!conclusionBlock?.heading) return;

  const conclusionChunks = conclusionBlock.chunks;
  if (conclusionChunks.length === 0) {
    out.push(
      error(
        "FAN-4a",
        "`believing` must be followed by the conclusion.",
        conclusionBlock.heading.span,
      ),
    );
  } else if (conclusionChunks.length > 1) {
    out.push(
      error(
        "FAN-4a",
        `A conclusion is a single chunk, but ${conclusionChunks.length} follow \`believing\`.`,
        { start: conclusionChunks[1]!.span.start, end: conclusionBlock.span.end },
      ),
    );
  }

  for (const block of rest) if (block.heading?.kind === "end") reportTextAfterEnd(block, out);
  const blocks = rest.filter((b) => b.heading?.kind !== "end");

  let i = 0;
  const first = blocks[0];
  if (first?.heading?.kind === "explicit-reasoning") {
    if (first.chunks.length !== 1) {
      out.push(
        error(
          "FAN-4b",
          first.chunks.length === 0
            ? "Explicit reasoning needs one chunk saying how the premises support the conclusion."
            : `Explicit reasoning is a single chunk, but ${first.chunks.length} follow the keyphrase.`,
          first.chunks.length === 0
            ? first.heading.span
            : { start: first.chunks[1]!.span.start, end: first.span.end },
        ),
      );
    }
    i = 1;
    if (blocks[1]?.heading?.kind === "premises") {
      i = 2;
    } else {
      out.push(
        error("FAN-4b", "Explicit reasoning must be followed by `to these premises`.", first.span),
      );
    }
  } else if (first?.heading?.kind === "implicit-reasoning") {
    if (first.chunks.length === 0) {
      out.push(
        error(
          "FAN-4b",
          "Implicit reasoning must be followed by at least one premise.",
          first.heading.span,
        ),
      );
    }
    i = 1;
  } else {
    out.push(
      error(
        "FAN-6",
        "The argument has no reasoning: follow the conclusion with `is justified by …` or `is required by …`.",
        conclusionBlock.heading.span,
      ),
    );
  }

  const seen = new Set<string>();
  for (const block of blocks.slice(i)) {
    const kind = block.heading!.kind;
    if ((kind === "with" || kind === "unless") && !seen.has(kind)) {
      seen.add(kind);
      continue;
    }
    const message =
      kind === "with" || kind === "unless"
        ? `An argument has at most one ${BLOCK_NAMES[kind]}.`
        : `${capitalize(BLOCK_NAMES[kind])} is out of place: an argument is a conclusion, reasoning and premises, then optional bindings and defeaters.`;
    out.push(error("FAN-6", message, block.heading!.span));
  }
}

/**
 * Check the contents of premise, binding and defeater blocks, and labels on keyphrases and
 * empty labels (Rules 4.c–4.e and 7).
 *
 * @param block - Any block.
 * @param out - Diagnostics to append to.
 */
function checkBlockContents(block: Block, out: Diagnostic[]): void {
  const heading = block.heading;
  if (heading && /\{[^{}]*\}\s*$/.test(heading.text)) {
    out.push(
      error(
        "FAN-7",
        "A keyphrase can't carry a label; put the label on the chunk after it.",
        heading.span,
      ),
    );
  }
  for (const chunk of block.chunks) {
    if (splitLabel(chunk.source).emptyLabel) {
      out.push(
        error(
          "FAN-7",
          "This label is empty; write a name between the braces or remove them.",
          chunk.span,
        ),
      );
    }
  }
  if (!heading) return;
  if (heading.kind === "premises" && block.chunks.length === 0) {
    out.push(
      error(
        "FAN-4c",
        "`to these premises` must be followed by at least one premise.",
        heading.span,
      ),
    );
  }
  if (heading.kind === "unless" && block.chunks.length === 0) {
    out.push(error("FAN-4e", "`unless` must be followed by at least one defeater.", heading.span));
  }
  if (heading.kind === "with") {
    if (block.chunks.length === 0) {
      out.push(error("FAN-4d", "`with` must be followed by at least one binding.", heading.span));
    }
    for (const chunk of block.chunks) {
      if (!splitBinding(chunk.text)) {
        out.push(
          error(
            "FAN-4d",
            "A binding is written `term : meaning`, with text on both sides of the colon.",
            chunk.span,
          ),
        );
      }
    }
  }
}

/**
 * Report chunks that follow `end`, which closes the block they would belong to (Rule 6).
 *
 * @param block - An `end` block.
 * @param out - Diagnostics to append to.
 */
function reportTextAfterEnd(block: Block, out: Diagnostic[]): void {
  const first = block.chunks[0];
  if (first) {
    out.push(
      error("FAN-6", "This text follows `end` and so belongs to no block.", {
        start: first.span.start,
        end: block.span.end,
      }),
    );
  }
}

/**
 * Check labels: references must resolve, and labels other than finding labels must be unique.
 *
 * @param doc - The document.
 * @param options - Finding-label test and external labels.
 * @param out - Diagnostics to append to.
 */
function checkLabels(doc: FanDocument, options: ValidateOptions, out: Diagnostic[]): void {
  const isFinding = options.isFindingLabel ?? isFindingLabelDefault;
  const chunks = doc.blocks.flatMap((b) => b.chunks);
  const defined = new Set<string>();
  for (const chunk of chunks) {
    if (chunk.label === undefined) continue;
    const key = labelKey(chunk.label);
    if (defined.has(key) && !isFinding(chunk.label)) {
      out.push(
        error(
          "FAN-ref",
          `The label {${chunk.label}} is already used; labels must be unique.`,
          chunk.span,
        ),
      );
    }
    defined.add(key);
  }
  const known = new Set([...defined, ...[...(options.externalLabels ?? [])].map(labelKey)]);
  for (const chunk of chunks) {
    if (chunk.ref === undefined || isFinding(chunk.ref)) continue;
    if (!known.has(labelKey(chunk.ref))) {
      out.push(error("FAN-ref", `No chunk has the label {${chunk.ref}}.`, chunk.span));
    }
  }
}

/**
 * Check bindings: Rule E (one value per term) and Rule 5 (bound terms are marked everywhere,
 * and marked terms are bound).
 *
 * @param doc - The document.
 * @param options - External bindings.
 * @param out - Diagnostics to append to.
 */
function checkBindings(doc: FanDocument, options: ValidateOptions, out: Diagnostic[]): void {
  const values = new Map<string, string>();
  for (const b of options.externalBindings ?? []) {
    const term = normalizeTerm(b.term);
    if (!values.has(term)) values.set(term, b.value);
  }
  const all: Binding[] = [...doc.leadingBindings, ...doc.arguments.flatMap((a) => a.bindings)];
  for (const binding of all) {
    const earlier = values.get(binding.term);
    if (earlier === undefined) {
      values.set(binding.term, binding.value);
    } else if (normalizeTerm(earlier) !== normalizeTerm(binding.value)) {
      out.push(
        error(
          "FAN-E",
          `<${binding.term}> is already bound to “${earlier}”; a term keeps one meaning throughout.`,
          binding.span,
        ),
      );
    }
  }

  const reportedUnbound = new Set<string>();
  for (const block of doc.blocks) {
    const isBindingBlock = block.heading?.kind === "with";
    for (const chunk of block.chunks) {
      const scope = isBindingBlock ? bindingValueText(chunk) : { text: chunk.text, offset: 0 };
      for (const t of markedTerms(scope.text)) {
        if (!values.has(t.term) && !reportedUnbound.has(t.term)) {
          reportedUnbound.add(t.term);
          out.push(
            warning(
              "FAN-5",
              `<${t.term}> is marked as a bound term, but nothing binds it.`,
              offsetSpan(chunk, scope.offset + t.start, scope.offset + t.end),
            ),
          );
        }
      }
      if (!isBindingBlock) reportUnmarked(chunk, values.keys(), out);
    }
  }
}

/** A piece of a chunk's text and where it starts in that text. */
interface TextAt {
  /** The text. */
  text: string;
  /** Its offset in the chunk's text. */
  offset: number;
}

/**
 * The part of a binding chunk right of its colon, with its offset in the chunk text.
 *
 * @param chunk - A binding chunk.
 * @returns The value text and its offset.
 */
function bindingValueText(chunk: Chunk): TextAt {
  const marked = /^\s*(?:<[^<>]*>|\/[^/]*\/)/.exec(chunk.text);
  const colon = chunk.text.indexOf(":", marked ? marked[0].length : 0);
  return colon < 0
    ? { text: "", offset: 0 }
    : { text: chunk.text.slice(colon + 1), offset: colon + 1 };
}

/**
 * Warn about each place a bound term appears without being marked (Rule 5).
 *
 * @param chunk - A non-binding chunk.
 * @param terms - The bound terms.
 * @param out - Diagnostics to append to.
 */
function reportUnmarked(chunk: Chunk, terms: Iterable<string>, out: Diagnostic[]): void {
  // Blank out marked spans so that a term inside them doesn't count as unmarked.
  let text = chunk.text;
  for (const t of markedTerms(chunk.text)) {
    text = text.slice(0, t.start) + " ".repeat(t.end - t.start) + text.slice(t.end);
  }
  for (const term of terms) {
    const pattern = new RegExp(
      `(?<![\\p{L}\\p{N}_])${term.split(" ").map(escapeRegExp).join("\\s+")}(?![\\p{L}\\p{N}_])`,
      "giu",
    );
    for (const m of text.matchAll(pattern)) {
      out.push(
        warning(
          "FAN-5",
          `“${m[0]}” is a bound term; mark it as <${m[0]}> (Rule 5).`,
          offsetSpan(chunk, m.index, m.index + m[0].length),
        ),
      );
    }
  }
}

/**
 * Map an offset range in a chunk's text to a document span. For chunks joined from several
 * lines the offsets no longer line up, so the whole chunk's span is used instead.
 *
 * @param chunk - The chunk.
 * @param start - Start offset in `chunk.text`.
 * @param end - End offset in `chunk.text`.
 * @returns The document span.
 */
function offsetSpan(chunk: Chunk, start: number, end: number): Span {
  const singleLine = chunk.span.end - chunk.span.start === chunk.source.length;
  return singleLine ? { start: chunk.span.start + start, end: chunk.span.start + end } : chunk.span;
}

/**
 * Escape a string for use inside a regular expression.
 *
 * @param s - Any text.
 * @returns The text with regex metacharacters escaped.
 */
function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

/**
 * Upper-case the first character.
 *
 * @param s - Any text.
 * @returns The text with its first character upper-cased.
 */
function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Make an error diagnostic.
 *
 * @param code - The rule's code.
 * @param message - What's wrong.
 * @param span - Where.
 * @returns The diagnostic.
 */
function error(code: Diagnostic["code"], message: string, span: Span): Diagnostic {
  return { code, severity: "error", message, span };
}

/**
 * Make a warning diagnostic.
 *
 * @param code - The rule's code.
 * @param message - What's likely wrong.
 * @param span - Where.
 * @returns The diagnostic.
 */
function warning(code: Diagnostic["code"], message: string, span: Span): Diagnostic {
  return { code, severity: "warning", message, span };
}
