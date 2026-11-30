/**
 * Tests for the builder's text edits: inserting premises and defeaters, replacing a chunk's
 * text, splitting off an extra argument and relabelling for export.
 */
import { describe, expect, it } from "vitest";
import {
  applyEdit,
  insertDefeater,
  insertPremise,
  relabel,
  replaceChunkText,
  splitArgument,
} from "../src/builder";
import { parse } from "../src/parser";

const ROOT = `believing
    Sparse attention is unsuitable {C1}
is justified by these premises
    Recall degrades {P1}
    Compute savings do not offset the loss {P2} % trailing
unless
    Retraining preserves recall {D1}
`;

describe("insertPremise", () => {
  it("appends a premise with the next free P label after the last premise", () => {
    const doc = parse(ROOT);
    const result = insertPremise(doc, "Latency grows");
    expect(result?.label).toBe("P3");
    const text = applyEdit(ROOT, result!.edit);
    expect(text).toContain(
      "    Compute savings do not offset the loss {P2} % trailing\n    Latency grows {P3}\nunless",
    );
    expect(parse(text).diagnostics).toEqual([]);
  });

  it("uses a given label, such as a finding id, instead of a new one", () => {
    const doc = parse(ROOT);
    const result = insertPremise(doc, "Lee & Park observe a drop", "f-lee2025-k3x9");
    expect(result?.label).toBe("f-lee2025-k3x9");
    const text = applyEdit(ROOT, result!.edit);
    expect(text).toContain("    Lee & Park observe a drop {f-lee2025-k3x9}\nunless");
    expect(parse(text).diagnostics).toEqual([]);
  });

  it("adds to the premise block after explicit reasoning", () => {
    const src = "believing\n  A\nis justified by applying\n  R\nto these premises\n  B {P1}\n";
    const result = insertPremise(parse(src), "C");
    expect(applyEdit(src, result!.edit)).toBe(
      "believing\n  A\nis justified by applying\n  R\nto these premises\n  B {P1}\n  C {P2}\n",
    );
  });

  it("adds the first premise under an empty premise block", () => {
    const src = "believing\n    {P2}\nis justified by these premises\n";
    const result = insertPremise(parse(src), "B");
    expect(result?.label).toBe("P1");
    expect(applyEdit(src, result!.edit)).toBe(
      "believing\n    {P2}\nis justified by these premises\n    B {P1}\n",
    );
  });

  it("returns undefined when the argument has no reasoning block", () => {
    expect(insertPremise(parse("believing\n  A\n"), "B")).toBeUndefined();
    expect(insertPremise(parse(""), "B")).toBeUndefined();
  });
});

describe("insertDefeater", () => {
  it("appends to the unless block with the next free D label", () => {
    const result = insertDefeater(parse(ROOT), "Benchmarks are synthetic");
    expect(result?.label).toBe("D2");
    const text = applyEdit(ROOT, result!.edit);
    expect(
      text.endsWith("    Retraining preserves recall {D1}\n    Benchmarks are synthetic {D2}\n"),
    ).toBe(true);
    expect(parse(text).diagnostics).toEqual([]);
  });

  it("creates an unless block at the end of the argument when there is none", () => {
    const src =
      "believing\n    A {C1}\nis justified by these premises\n    B {P1}\nwith these bindings\n    <x> : y\n";
    const result = insertDefeater(parse(src), "Not A");
    expect(result?.label).toBe("D1");
    const text = applyEdit(src, result!.edit);
    expect(text).toBe(`${src}unless\n    Not A {D1}\n`);
    expect(parse(text).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("works on text without a final newline", () => {
    const src = "believing\n    A\nis justified by these premises\n    B";
    const result = insertDefeater(parse(src), "C");
    expect(applyEdit(src, result!.edit)).toBe(`${src}\nunless\n    C {D1}`);
  });
});

describe("replaceChunkText", () => {
  it("replaces a chunk's text and keeps its label", () => {
    const doc = parse(ROOT);
    const edit = replaceChunkText(
      doc.arguments[0]!.conclusion!,
      "Sparse attention is unsuitable beyond 32k tokens",
    );
    expect(applyEdit(ROOT, edit)).toContain(
      "believing\n    Sparse attention is unsuitable beyond 32k tokens {C1}\nis justified",
    );
  });

  it("replaces a chunk without a label", () => {
    const src = "believing\n  A\nis justified by these premises\n  B\n";
    const edit = replaceChunkText(parse(src).arguments[0]!.conclusion!, "New");
    expect(applyEdit(src, edit)).toBe("believing\n  New\nis justified by these premises\n  B\n");
  });
});

describe("splitArgument", () => {
  const TWO = `believing
    A {C1}
is justified by these premises
    B {P1}

% about P1
believing
    {P1}
is justified by these premises
    C % why
`;

  it("returns the extra argument's text, the edit that removes it, and what it supports", () => {
    const split = splitArgument(parse(TWO), 1);
    expect(split?.supports).toBe("P1");
    expect(split?.addresses).toBeUndefined();
    expect(split?.text).toBe(
      "% about P1\nbelieving\n    {P1}\nis justified by these premises\n    C % why",
    );
    const rest = applyEdit(TWO, split!.edit);
    expect(rest).toBe("believing\n    A {C1}\nis justified by these premises\n    B {P1}\n");
    expect(parse(rest).diagnostics).toEqual([]);
  });

  it("reads addresses from a % addresses comment", () => {
    const src =
      "believing\n  A\nis justified by these premises\n  B\nunless\n  X {D1}\n% addresses {D1}\nbelieving\n  not X\nis justified by these premises\n  Y\n";
    const split = splitArgument(parse(src), 1);
    expect(split?.addresses).toBe("D1");
    expect(split?.supports).toBeUndefined();
  });

  it("sets neither when the argument hangs off nothing", () => {
    const src =
      "believing\n  A\nis justified by these premises\n  B\nbelieving\n  C\nis justified by these premises\n  D\n";
    const split = splitArgument(parse(src), 1);
    expect(split).toMatchObject({ text: "believing\n  C\nis justified by these premises\n  D" });
    expect(split?.supports).toBeUndefined();
    expect(split?.addresses).toBeUndefined();
    expect(applyEdit(src, split!.edit)).toBe(
      "believing\n  A\nis justified by these premises\n  B\n",
    );
  });

  it("returns undefined for the first argument or an index out of range", () => {
    expect(splitArgument(parse(TWO), 0)).toBeUndefined();
    expect(splitArgument(parse(TWO), 2)).toBeUndefined();
  });
});

describe("relabel", () => {
  const CHILD = `% addresses {D2}
believing
    The drop also appears on real workloads {C}
is justified by these premises
    Production logs show it {P1}
    Ortiz et al. report it {f-ortiz2026-ab12}
    {P1}
`;

  it("renames labels, references and % addresses labels through the callback", () => {
    const out = relabel(parse(CHILD), (label, site) =>
      label.startsWith("f-") ? label : site === "comment" ? `X.${label}` : `D2.${label}`,
    );
    expect(out).toBe(`% addresses {X.D2}
believing
    The drop also appears on real workloads {D2.C}
is justified by these premises
    Production logs show it {D2.P1}
    Ortiz et al. report it {f-ortiz2026-ab12}
    {D2.P1}
`);
  });

  it("reports a conclusion that refers to a label as its own site", () => {
    const sites: string[] = [];
    relabel(
      parse("believing\n    {P1}\nis justified by these premises\n    B {P1}\n    {P1}\n"),
      (label, site) => {
        sites.push(site);
        return label;
      },
    );
    expect(sites).toEqual(["conclusion", "label", "ref"]);
  });

  it("returns the text unchanged when the callback keeps every label", () => {
    expect(relabel(parse(CHILD), (label) => label)).toBe(CHILD);
  });
});
