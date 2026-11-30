/**
 * Tests for the lexer: chunks, keyphrases, labels, bound terms and comments (Rules 1–3, 5, 7).
 *
 * The tables reproduce the TM's chunk-level examples (Examples 5–8, 38 and 39).
 */
import { describe, expect, it } from "vitest";
import { lex, labelKey, markedTerms, matchKeyphrase, splitBinding, splitLabel } from "../src/lexer";

describe("Rule 1: case-insensitive keyphrases (Example 5)", () => {
  it.each(["Believing", "believing", "beLieVING", "BELIEVING"])("%s", (text) => {
    expect(matchKeyphrase(text)?.kind).toBe("believing");
  });
});

describe("Rule 2: chunks (Example 6)", () => {
  it("treats each line as one chunk and ignores leading whitespace", () => {
    const { chunks } = lex("Socrates is mortal.\n   The modus ponens inference rule.\n");
    expect(chunks.map((c) => c.text)).toEqual([
      "Socrates is mortal.",
      "The modus ponens inference rule.",
    ]);
    expect(chunks[1]?.span).toEqual({ start: 23, end: 55 });
  });

  it("joins lines ending in a backslash into one chunk", () => {
    const text = [
      "This is a long sentence in which we use a backslash\\",
      "to indicate that we are continuing it on multiple lines\\",
      "    even in the absence of text formatting such as was\\",
      "in preceding chunk.",
      "sin(x) + sin(y) > cos (z)",
    ].join("\n");
    const { chunks } = lex(text);
    expect(chunks).toHaveLength(2);
    expect(chunks[0]?.text).toBe(
      "This is a long sentence in which we use a backslash to indicate that we are continuing " +
        "it on multiple lines even in the absence of text formatting such as was in preceding chunk.",
    );
    expect(chunks[0]?.span).toEqual({ start: 0, end: text.indexOf("\nsin") });
  });

  it("skips blank lines", () => {
    expect(lex("\n\n  \nA\n\n").chunks.map((c) => c.text)).toEqual(["A"]);
  });
});

describe("Rule 3: keyphrases", () => {
  it.each([
    ["Believing", "believing"],
    ["is justified by applying", "explicit-reasoning"],
    ["to these premises", "premises"],
    ["unless", "unless"],
    ["with", "with"],
    ["is required by these premises", "implicit-reasoning"],
    ["unless my arm falls off", "unless"],
    ["END of an era", "end"],
    ["with these bindings", "with"],
    ["Believing{Socrates-will-die}", "believing"],
  ])("Example 7: %s is a keyphrase chunk", (text, kind) => {
    expect(matchKeyphrase(text)?.kind).toBe(kind);
  });

  it.each([
    "Don’t stop believing",
    "A cat is a better pet than a dog",
    "required",
    "Jonathan and I went to the baseball game with Tim",
    "No! I won’t do it, unless you give me $85.77",
    "And now we come to the end of this example",
    "Without a doubt",
    "Endangered species are protected",
    "is justified",
    "to these propositions",
    "end-to-end tests pass",
    "with-holding tax is legal",
    "Unless’s meaning is clear",
  ])("Example 8: %s has no keyphrase", (text) => {
    expect(matchKeyphrase(text)).toBeUndefined();
  });

  it("reports the strength of reasoning keyphrases", () => {
    expect(matchKeyphrase("is required by applying")).toMatchObject({
      kind: "explicit-reasoning",
      strength: "required",
    });
    expect(matchKeyphrase("IS JUSTIFIED BY THESE PREMISES")).toMatchObject({
      kind: "implicit-reasoning",
      strength: "justified",
    });
  });

  it("allows any whitespace between the words of a keyphrase", () => {
    expect(matchKeyphrase("is   justified\tby applying")?.kind).toBe("explicit-reasoning");
  });
});

describe("Rule 7: labels", () => {
  it.each([
    ["{1}", "1"],
    ["{alpha}", "alpha"],
    ["{cmh-label}", "cmh-label"],
    ["{COVID     19}", "COVID     19"],
    ["{198,319,791,961}", "198,319,791,961"],
    ["{P1}", "P1"],
    [
      "{This-is-a-very-long-impractical-but-valid-label}",
      "This-is-a-very-long-impractical-but-valid-label",
    ],
    ["{false   premise}", "false   premise"],
  ])("Example 38: %s is a valid label", (text, label) => {
    expect(splitLabel(`Some premise${text}`)).toEqual({ text: "Some premise", label });
  });

  it.each([
    "[1]",
    "alpha dog",
    "198.31",
    "{who",
    "This-is-a-very-long-impractical-and-invalid-label",
    "false premise",
  ])("Example 39: %s is not a label", (text) => {
    expect(splitLabel(`Some premise ${text}`)).toEqual({ text: `Some premise ${text}` });
  });

  it("Example 39: {} is an empty label", () => {
    expect(splitLabel("Some premise {}")).toEqual({ text: "Some premise", emptyLabel: true });
  });

  it("reads a chunk that is only a label as a reference (Example 42)", () => {
    expect(splitLabel("{Numbers-Cause-Accidents}")).toEqual({
      text: "{Numbers-Cause-Accidents}",
      ref: "Numbers-Cause-Accidents",
    });
  });

  it("compares labels case-insensitively, ignoring runs of whitespace", () => {
    expect(labelKey("COVID     19")).toBe(labelKey("covid 19"));
  });
});

describe("Rule 5: marked terms", () => {
  it("finds <term> and /term/ spans, case-folded", () => {
    expect(
      markedTerms("Sam is <Eligible> under the /US   Constitution/.").map((t) => t.term),
    ).toEqual(["eligible", "us constitution"]);
  });

  it("gives the offsets of each marked span", () => {
    expect(markedTerms("a <b> c")).toEqual([{ term: "b", start: 2, end: 5 }]);
  });

  it("does not mistake URLs, fractions or comparisons for marked terms", () => {
    expect(markedTerms("see https://bit.ly/cmhpubs and/or 3/4/5")).toEqual([]);
    expect(markedTerms("sin(x) + sin(y) > cos (z) and 1 < 2")).toEqual([]);
  });

  it("finds a marked term followed by a suffix, as in <item>s", () => {
    expect(markedTerms("combination of <item>s").map((t) => t.term)).toEqual(["item"]);
  });
});

describe("comments", () => {
  it("records comment lines and trailing comments (Examples 31 and 37)", () => {
    const text = "% first line\nSam is 57 years old              % (well, she’s 63 now)\n";
    const { chunks, comments } = lex(text);
    expect(chunks.map((c) => c.text)).toEqual(["Sam is 57 years old"]);
    expect(comments).toEqual([
      { text: " first line", span: { start: 0, end: 12 }, trailing: false },
      {
        text: " (well, she’s 63 now)",
        span: { start: text.indexOf("% ("), end: text.length - 1 },
        trailing: true,
      },
    ]);
    expect(chunks[0]?.comment).toBe(comments[1]);
  });

  it("only starts a comment at a % that begins a line or follows whitespace", () => {
    const { chunks, comments } = lex("Lee & Park observe a >40% recall drop {f-lee2025-k3x9}");
    expect(chunks[0]?.text).toBe("Lee & Park observe a >40% recall drop {f-lee2025-k3x9}");
    expect(comments).toEqual([]);
  });

  it("ends a continued chunk at a comment line or blank line (Rule 2: the next line joins)", () => {
    expect(lex("A long \\\n% note\nchunk").chunks.map((c) => c.text)).toEqual(["A long", "chunk"]);
    expect(lex("A long \\\n\nchunk").chunks.map((c) => c.text)).toEqual(["A long", "chunk"]);
  });

  it("does not continue a chunk through a backslash inside a comment", () => {
    expect(lex("A % note \\\nB").chunks.map((c) => c.text)).toEqual(["A", "B"]);
  });
});

describe("Rule 4.d: bindings", () => {
  it("splits at the first colon after a marked term", () => {
    expect(splitBinding("<a:b> : c")).toEqual({ term: "a:b", value: "c" });
    expect(splitBinding("<politics> : see https://x.org/a?q=1")).toEqual({
      term: "politics",
      value: "see https://x.org/a?q=1",
    });
  });

  it("rejects a chunk with no colon or an empty side", () => {
    expect(splitBinding("eligible is defined as fulfilling")).toBeUndefined();
    expect(splitBinding("<x> :")).toBeUndefined();
  });
});
