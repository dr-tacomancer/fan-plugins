/**
 * Tests for the text helpers behind the research commands: link targets, finding text from an
 * editor line, and note-name checks.
 */
import { describe, expect, it } from "vitest";
import { fileNameProblem, findingTextFromLine, wikilinkTarget } from "../src/model/text";

describe("wikilinkTarget", () => {
  it.each([
    ["[[Claim]]", "Claim"],
    ["[[Claims/Claim|alias]]", "Claims/Claim"],
    ["[[Claim#Heading]]", "Claim#Heading"],
    ["  [[Claim]] ", "Claim"],
    ["Claim", "Claim"],
    ["", null],
    ["[[]]", null],
  ])("%j → %j", (value, expected) => {
    expect(wikilinkTarget(value)).toBe(expected);
  });
});

describe("findingTextFromLine", () => {
  it.each([
    [
      "Recall falls sharply past 32k tokens (Table 3)",
      "Recall falls sharply past 32k tokens (Table 3)",
    ],
    ["  - Recall falls", "Recall falls"],
    ["* [ ] Recall falls", "Recall falls"],
    ["12. Recall falls", "Recall falls"],
    ["> Recall falls", "Recall falls"],
    ["## Recall falls", "Recall falls"],
    ["   ", ""],
  ])("%j → %j", (line, expected) => {
    expect(findingTextFromLine(line)).toBe(expected);
  });
});

describe("fileNameProblem", () => {
  it.each([
    "Sparse attention is unsuitable beyond 32k tokens",
    "lee2025SparseAttention",
    "Q-03 (draft)",
  ])("accepts %j", (name) => {
    expect(fileNameProblem(name)).toBeNull();
  });

  it.each(["", "  ", "a/b", "a:b", "what?", "a#b", "a|b", "[[a]]", "a^b", ".hidden"])(
    "rejects %j",
    (name) => {
      expect(fileNameProblem(name)).toEqual(expect.any(String));
    },
  );
});
