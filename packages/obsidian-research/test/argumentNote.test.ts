/**
 * Tests for putting a draft's FAN into a new argument note's Markdown.
 */
import { describe, expect, it } from "vitest";
import { noteInsertEdit, withFanBody } from "../src/model/argumentNote";
import { applyEdit } from "fan-core";

describe("withFanBody", () => {
  it("replaces the body of the first fan block", () => {
    const md = "---\ntype: argument\n---\n# T\n\n```fan\nbelieving\n    T\n```\n\n```fan\nX\n```\n";
    expect(withFanBody(md, "believing\n    {P2}\n")).toBe(
      "---\ntype: argument\n---\n# T\n\n```fan\nbelieving\n    {P2}\n```\n\n```fan\nX\n```\n",
    );
  });

  it("replaces an empty fan block's body", () => {
    expect(withFanBody("```fan\n```\n", "A\n")).toBe("```fan\nA\n```\n");
  });

  it("appends a fan block when the note has none", () => {
    expect(withFanBody("# T\n", "A\n")).toBe("# T\n\n```fan\nA\n```\n");
    expect(withFanBody("# T", "A\n")).toBe("# T\n\n```fan\nA\n```\n");
  });
});

describe("noteInsertEdit", () => {
  const md =
    "---\ntype: argument\n---\n```fan\nbelieving\n    A\nis justified by these premises\n    B {P1}\n```\n";

  it("inserts a premise into the first fan block, in note offsets", () => {
    const edit = noteInsertEdit(md, "premise", "C")!;
    expect(applyEdit(md, edit)).toBe(
      "---\ntype: argument\n---\n```fan\nbelieving\n    A\nis justified by these premises\n    B {P1}\n    C {P2}\n```\n",
    );
  });

  it("inserts a defeater with a given label", () => {
    const edit = noteInsertEdit(md, "defeater", "Not A", "f-x-1")!;
    expect(applyEdit(md, edit)).toContain("    B {P1}\nunless\n    Not A {f-x-1}\n```\n");
  });

  it("inserts into a note that isn't an argument note, or has no type", () => {
    const body = "```fan\nbelieving\n    A\nis justified by these premises\n    B {P1}\n```\n";
    for (const note of ["---\ntype: claim\n---\n" + body, "# Scratch\n\n" + body]) {
      const premise = applyEdit(note, noteInsertEdit(note, "premise", "C")!);
      expect(premise).toContain("    B {P1}\n    C {P2}\n```\n");
      const defeater = applyEdit(note, noteInsertEdit(note, "defeater", "Not A")!);
      expect(defeater).toContain("    B {P1}\nunless\n    Not A {D1}\n```\n");
    }
  });

  it("returns undefined when the note has no fan block or no argument", () => {
    expect(noteInsertEdit("# T\n", "premise", "C")).toBeUndefined();
    expect(noteInsertEdit("```fan\n```\n", "defeater", "C")).toBeUndefined();
  });
});
