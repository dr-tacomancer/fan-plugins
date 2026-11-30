/**
 * Tests for `findFanFences`: locating the bodies of `fan` code blocks in a Markdown note.
 */
import { describe, expect, it } from "vitest";
import { findFanFences, firstFanText } from "../src/fan/fences";

/**
 * The body text of each fan fence found.
 *
 * @param markdown - A note.
 * @returns The bodies, sliced from the note by the reported offsets.
 */
function bodies(markdown: string): string[] {
  return findFanFences(markdown).map((f) => {
    expect(f.text).toBe(markdown.slice(f.from, f.to));
    return f.text;
  });
}

describe("findFanFences", () => {
  it("finds the exact text between the fence lines", () => {
    const md = "# Title\n\n```fan\nbelieving\n  A\n```\nafter\n";
    expect(bodies(md)).toEqual(["believing\n  A"]);
    expect(findFanFences(md)[0]?.from).toBe(md.indexOf("believing"));
  });

  it("finds several fences, and an empty one", () => {
    expect(bodies("```fan\nA\n```\n\n```fan\n```\n")).toEqual(["A", ""]);
  });

  it("matches only the info string `fan`, allowing words after it", () => {
    expect(bodies("```fan title\nA\n```\n")).toEqual(["A"]);
    expect(bodies("``` fan\nA\n```\n")).toEqual(["A"]);
    expect(bodies("```FAN\nA\n```\n```fan-x\nB\n```\n```js\nC\n```\n")).toEqual([]);
  });

  it("accepts tilde fences and longer fences, closed by the same character and length", () => {
    expect(bodies("~~~fan\nA\n~~~\n")).toEqual(["A"]);
    expect(bodies("````fan\nA\n```\nB\n````\n")).toEqual(["A\n```\nB"]);
    expect(bodies("~~~fan\nA\n```\n~~~~\n")).toEqual(["A\n```"]);
  });

  it("allows up to three spaces of indentation on fence lines", () => {
    expect(bodies("   ```fan\nA\n   ```\n")).toEqual(["A"]);
    expect(bodies("    ```fan\nA\n    ```\n")).toEqual([]);
  });

  it("does not close on a fence line with text after it", () => {
    expect(bodies("```fan\nA\n``` not a close\n```\n")).toEqual(["A\n``` not a close"]);
  });

  it("runs an unclosed fence to the end of the note", () => {
    expect(bodies("```fan\nbelieving\n  A\n")).toEqual(["believing\n  A\n"]);
    expect(bodies("```fan")).toEqual([""]);
  });

  it("ignores a fan fence nested inside another fence", () => {
    expect(bodies("````md\n```fan\nA\n```\n````\n")).toEqual([]);
  });

  it("rejects a backtick fence whose info string contains a backtick", () => {
    expect(bodies("```fan`\nA\n```\n")).toEqual([]);
  });

  it("handles CRLF line endings", () => {
    const md = "```fan\r\nA\r\n```\r\n";
    expect(bodies(md)).toEqual(["A\r"]);
  });
});

describe("firstFanText", () => {
  it("returns the first fan block's body, or undefined when there is none", () => {
    expect(firstFanText("# T\n```js\nx\n```\n```fan\nA\n```\n```fan\nB\n```\n")).toBe("A");
    expect(firstFanText("# T\n")).toBeUndefined();
  });
});
