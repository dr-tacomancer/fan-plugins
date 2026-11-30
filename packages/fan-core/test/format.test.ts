/**
 * Tests for the formatter: canonical layout, and lossless round trips over every TM fixture.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { FanDocument } from "../src/ast";
import { format } from "../src/format";
import { parse } from "../src/parser";

/** Every fixture file's text, keyed by its path under `test/fixtures/`. */
const FIXTURES = ["valid", "semantic", "invalid"].flatMap((folder) =>
  readdirSync(join(import.meta.dirname, "fixtures", folder))
    .filter((f) => f.endsWith(".fan"))
    .map((f) => ({
      name: `${folder}/${f}`,
      text: readFileSync(join(import.meta.dirname, "fixtures", folder, f), "utf8"),
    })),
);

/**
 * The parts of a document a round trip must keep: every block heading, chunk and comment.
 *
 * @param doc - A parsed document.
 * @returns A span-free summary for comparison.
 */
function content(doc: FanDocument): unknown {
  return {
    blocks: doc.blocks.map((b) => ({
      heading: b.heading?.text,
      chunks: b.chunks.map((c) => ({ source: c.source, label: c.label, ref: c.ref })),
    })),
    comments: doc.comments.map((c) => ({ text: c.text, trailing: c.trailing })),
    arguments: doc.arguments.length,
    codes: doc.diagnostics.map((d) => d.code),
  };
}

describe("format", () => {
  it("lays out keyphrases flush left and chunks indented, with a blank line between arguments", () => {
    const text = `% intro
with these bindings
<x> : y
Believing
  A <x>{C}
   is justified by applying \\
by the book
to these premises
        B   % why
        C long \\
           chunk
% about the next one
believing
{C}
is justified by these premises
  D
end
`;
    expect(format(parse(text))).toBe(`% intro
with these bindings
    <x> : y

Believing
    A <x>{C}
is justified by applying by the book
to these premises
    B % why
    C long chunk

% about the next one
believing
    {C}
is justified by these premises
    D
end
`);
  });

  it("indents a comment line like the chunk that follows it", () => {
    const text = "Believing\n  A\nis justified by these premises\n% first premise\n  B\n";
    expect(format(parse(text))).toBe(
      "Believing\n    A\nis justified by these premises\n    % first premise\n    B\n",
    );
  });

  it("accepts a custom indent", () => {
    expect(format(parse("Believing\nA"), { indent: "\t" })).toBe("Believing\n\tA\n");
  });

  it("formats an empty document as empty text", () => {
    expect(format(parse(""))).toBe("");
  });

  describe.each(FIXTURES)("$name", ({ text }) => {
    const doc = parse(text);
    const formatted = format(doc);

    it("keeps every chunk, label and comment", () => {
      expect(content(parse(formatted))).toEqual(content(doc));
    });

    it("is idempotent", () => {
      expect(format(parse(formatted))).toBe(formatted);
    });
  });
});
