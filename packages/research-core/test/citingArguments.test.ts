/**
 * Tests for `ResearchIndex.citingArguments`: from a finding id to the argument notes whose FAN
 * text labels a premise or defeater with it, and the conclusion label of that argument.
 */
import { describe, expect, it } from "vitest";
import { argumentVault, CHILD_FAN, load, makeIndex, n, withNotes } from "./argumentVault";

describe("citingArguments", () => {
  it("gives the argument, role and conclusion label of a premise that carries the finding", () => {
    const index = load();
    expect(index.citingArguments("f-lee-aaaa")).toEqual([
      { argument: "Child.md", role: "premise", conclusion: "P1" },
    ]);
  });

  it("counts a finding used as a defeater, with the defeater role", () => {
    const index = load();
    expect(index.citingArguments("f-nair-dddd")).toEqual([
      { argument: "Root.md", role: "defeater", conclusion: "C1" },
    ]);
  });

  it("lists every citing argument note, ordered by note id", () => {
    const other = n(
      "Another",
      { type: "argument", claim: "[[Sparse attention is unsuitable for long context]]" },
      `believing
    Recall suffers
is justified by these premises
    Lee & Park observe a recall drop {f-lee-aaaa}
`,
    );
    const index = load(withNotes(argumentVault(), other));
    expect(index.citingArguments("f-lee-aaaa")).toEqual([
      { argument: "Another.md", role: "premise" },
      { argument: "Child.md", role: "premise", conclusion: "P1" },
    ]);
  });

  it("returns an empty list for a finding no argument cites, and for an unknown id", () => {
    const index = load();
    expect(index.citingArguments("f-lee-bbbb")).toEqual([]);
    expect(index.citingArguments("f-nobody-zzzz")).toEqual([]);
  });

  it("ignores case and spacing in labels, as FAN does", () => {
    const child = n(
      "Child",
      { type: "argument", parent: "[[Root]]", supports: "P1" },
      CHILD_FAN.replace("{f-lee-aaaa}", "{ F-LEE-AAAA }"),
    );
    const index = load(withNotes(argumentVault(), child));
    expect(index.citingArguments("f-lee-aaaa")).toEqual([
      { argument: "Child.md", role: "premise", conclusion: "P1" },
    ]);
  });

  it("doesn't count a chunk that only refers to the finding", () => {
    const child = n(
      "Child",
      { type: "argument", parent: "[[Root]]", supports: "P1" },
      `believing
    {P1}
is justified by these premises
    {f-lee-aaaa}
`,
    );
    const index = load(withNotes(argumentVault(), child));
    expect(index.citingArguments("f-lee-aaaa")).toEqual([]);
  });

  it("follows changes to argument notes", () => {
    const notes = argumentVault();
    const index = makeIndex(new Set([...notes.map((x) => x.id), "Extra.md"]));
    index.load(notes);

    const extra = n(
      "Extra",
      { type: "argument", parent: "[[Root]]", supports: "P2" },
      `believing
    {P2}
is justified by these premises
    Long inputs lose recall {f-lee-bbbb}
`,
    );
    index.upsert(extra);
    index.flush();
    expect(index.citingArguments("f-lee-bbbb")).toEqual([
      { argument: "Extra.md", role: "premise", conclusion: "P2" },
    ]);

    index.upsert({ ...extra, fan: extra.fan!.replace(" {f-lee-bbbb}", " {P1}") });
    index.flush();
    expect(index.citingArguments("f-lee-bbbb")).toEqual([]);

    index.remove("Child.md");
    index.flush();
    expect(index.citingArguments("f-lee-aaaa")).toEqual([]);
  });
});
