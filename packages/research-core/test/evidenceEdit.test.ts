/**
 * Tests for the evidence edits: adding findings, and adding, updating and removing evidence links
 * in a properties object.
 */
import { describe, expect, it } from "vitest";
import {
  addFinding,
  linkEvidence,
  removeEvidenceLink,
  updateEvidenceLink,
} from "../src/evidenceEdit";

/** Compare claim links by exact text, as a host without link resolution would. */
const same = (a: unknown, b: string): boolean => a === b;

describe("addFinding (row 10, row 14)", () => {
  it("creates the findings list when missing", () => {
    const props: Record<string, unknown> = { type: "source" };
    addFinding(props, { id: "f-a-1111", text: "T", locator: "p. 2" });
    expect(props).toEqual({
      type: "source",
      findings: [{ id: "f-a-1111", text: "T", locator: "p. 2" }],
    });
  });

  it("appends without touching other keys or entries", () => {
    const first = { id: "f-a-1111", text: "Old", extra: "kept" };
    const props: Record<string, unknown> = { type: "source", citekey: "b", findings: [first] };
    addFinding(props, { id: "f-a-2222", text: "New" });
    expect(props).toEqual({
      type: "source",
      citekey: "b",
      findings: [first, { id: "f-a-2222", text: "New" }],
    });
    expect((props["findings"] as unknown[])[0]).toBe(first);
  });

  it("leaves out an empty locator", () => {
    const props: Record<string, unknown> = {};
    addFinding(props, { id: "f-a-1111", text: "T", locator: "  " });
    expect(props["findings"]).toEqual([{ id: "f-a-1111", text: "T" }]);
  });

  it("refuses to overwrite findings that isn't a list", () => {
    const props: Record<string, unknown> = { findings: "notes by hand" };
    expect(() => addFinding(props, { id: "f-a-1111", text: "T" })).toThrow(/findings/);
    expect(props["findings"]).toBe("notes by hand");
  });

  it("refuses an id that is already listed", () => {
    const props: Record<string, unknown> = { findings: [{ id: "f-a-1111", text: "T" }] };
    expect(() => addFinding(props, { id: "f-a-1111", text: "U" })).toThrow(/f-a-1111/);
  });
});

describe("linkEvidence (rows 11–13)", () => {
  const link = {
    finding: "f-a-1111",
    claim: "[[Sparse attention is unsuitable]]",
    stance: "contradicts" as const,
    weight: "moderate",
    note: "multi-hop",
  };

  it("appends a link with the claim exactly as the host wrote it", () => {
    const props: Record<string, unknown> = { type: "source" };
    expect(linkEvidence(props, link, same)).toBe("added");
    expect(props["evidence"]).toEqual([link]);
  });

  it("leaves out an empty note", () => {
    const props: Record<string, unknown> = {};
    linkEvidence(props, { ...link, note: "" }, same);
    expect(props["evidence"]).toEqual([
      { finding: link.finding, claim: link.claim, stance: "contradicts", weight: "moderate" },
    ]);
  });

  it("updates the link for the same finding and claim instead of adding one (row 12)", () => {
    const other = { finding: "f-a-2222", claim: link.claim, stance: "supports", weight: "weak" };
    const existing = { ...link, extra: "kept" };
    const props: Record<string, unknown> = { evidence: [other, existing] };
    expect(
      linkEvidence(props, { ...link, stance: "qualifies", weight: "strong", note: "" }, same),
    ).toBe("updated");
    expect(props["evidence"]).toEqual([
      other,
      {
        finding: link.finding,
        claim: link.claim,
        stance: "qualifies",
        weight: "strong",
        extra: "kept",
      },
    ]);
  });

  it("asks the host whether two claim links are the same claim", () => {
    const props: Record<string, unknown> = {
      evidence: [{ ...link, claim: "[[Claims/Sparse attention is unsuitable|alias]]" }],
    };
    const resolvesSame = (a: unknown, b: string): boolean =>
      typeof a === "string" && a.includes("Sparse attention") && b.includes("Sparse attention");
    expect(linkEvidence(props, link, resolvesSame)).toBe("updated");
    expect(props["evidence"]).toHaveLength(1);
  });

  it("refuses to overwrite evidence that isn't a list", () => {
    const props: Record<string, unknown> = { evidence: { a: 1 } };
    expect(() => linkEvidence(props, link, same)).toThrow(/evidence/);
  });
});

/** A source's properties with several links around the targeted one. */
function sourceWithLinks(): Record<string, unknown> {
  return {
    type: "source",
    findings: [
      { id: "f-a-1111", text: "One" },
      { id: "f-a-2222", text: "Two" },
    ],
    evidence: [
      { finding: "f-a-2222", claim: "[[A]]", stance: "supports", weight: "weak" },
      {
        finding: "f-a-1111",
        claim: "[[A]]",
        stance: "contradicts",
        weight: "moderate",
        note: "n",
        extra: "kept",
      },
      { finding: "f-a-1111", claim: "[[B]]", stance: "qualifies", weight: "strong" },
    ],
  };
}

describe("updateEvidenceLink", () => {
  const edit = {
    finding: "f-a-1111",
    claim: "[[A]]",
    stance: "supports" as const,
    weight: "strong",
    note: "new",
  };

  it("changes only the targeted link's stance, weight and note, keeping other keys", () => {
    const props = sourceWithLinks();
    const before = structuredClone(props);
    const evidence = props["evidence"] as unknown[];
    const [first, , third] = evidence;
    expect(updateEvidenceLink(props, edit, same)).toBe(true);
    expect(props["evidence"]).toEqual([
      (before["evidence"] as unknown[])[0],
      {
        finding: "f-a-1111",
        claim: "[[A]]",
        stance: "supports",
        weight: "strong",
        note: "new",
        extra: "kept",
      },
      (before["evidence"] as unknown[])[2],
    ]);
    expect(evidence[0]).toBe(first);
    expect(evidence[2]).toBe(third);
    expect(props["findings"]).toEqual(before["findings"]);
  });

  it("removes the note key when the new note is empty", () => {
    const props = sourceWithLinks();
    updateEvidenceLink(props, { ...edit, note: "  " }, same);
    expect((props["evidence"] as unknown[])[1]).toEqual({
      finding: "f-a-1111",
      claim: "[[A]]",
      stance: "supports",
      weight: "strong",
      extra: "kept",
    });
  });

  it("asks the host whether two claim links are the same claim", () => {
    const props = sourceWithLinks();
    const aliasSame = (a: unknown, b: string): boolean =>
      a === "[[A]]" && b === "[[Claims/A|alias]]";
    expect(updateEvidenceLink(props, { ...edit, claim: "[[Claims/A|alias]]" }, aliasSame)).toBe(
      true,
    );
    expect((props["evidence"] as Record<string, unknown>[])[1]?.["stance"]).toBe("supports");
    expect((props["evidence"] as Record<string, unknown>[])[1]?.["claim"]).toBe("[[A]]");
  });

  it("changes only the first of two identical links", () => {
    const dup = { finding: "f-a-1111", claim: "[[A]]", stance: "related", weight: "weak" };
    const props: Record<string, unknown> = { evidence: [{ ...dup }, { ...dup }] };
    updateEvidenceLink(props, edit, same);
    expect((props["evidence"] as unknown[])[1]).toEqual(dup);
    expect((props["evidence"] as Record<string, unknown>[])[0]?.["stance"]).toBe("supports");
  });

  it.each([
    ["an unknown finding", { ...edit, finding: "f-a-9999" }, sourceWithLinks],
    ["an unknown claim", { ...edit, claim: "[[C]]" }, sourceWithLinks],
    ["no evidence property", edit, () => ({ type: "source" })],
    ["an evidence property that isn't a list", edit, () => ({ evidence: "by hand" })],
  ])("leaves the properties unchanged for %s", (_, link, make) => {
    const props: Record<string, unknown> = make();
    const before = structuredClone(props);
    expect(updateEvidenceLink(props, link, same)).toBe(false);
    expect(props).toEqual(before);
  });
});

describe("removeEvidenceLink", () => {
  const target = { finding: "f-a-1111", claim: "[[A]]" };

  it("removes only the targeted link and never touches findings", () => {
    const props = sourceWithLinks();
    const before = structuredClone(props);
    const evidence = props["evidence"] as unknown[];
    const [first, , third] = evidence;
    expect(removeEvidenceLink(props, target, same)).toBe(true);
    expect(props["evidence"]).toEqual([
      (before["evidence"] as unknown[])[0],
      (before["evidence"] as unknown[])[2],
    ]);
    expect(evidence).toEqual([first, third]);
    expect(evidence[0]).toBe(first);
    expect(props["findings"]).toEqual(before["findings"]);
  });

  it("keeps the finding when its last link goes", () => {
    const props: Record<string, unknown> = {
      findings: [{ id: "f-a-1111", text: "One" }],
      evidence: [{ finding: "f-a-1111", claim: "[[A]]", stance: "supports", weight: "weak" }],
    };
    expect(removeEvidenceLink(props, target, same)).toBe(true);
    expect(props).toEqual({ findings: [{ id: "f-a-1111", text: "One" }], evidence: [] });
  });

  it("asks the host whether two claim links are the same claim", () => {
    const props = sourceWithLinks();
    const aliasSame = (a: unknown, b: string): boolean =>
      a === "[[B]]" && b === "[[Claims/B|alias]]";
    expect(
      removeEvidenceLink(props, { finding: "f-a-1111", claim: "[[Claims/B|alias]]" }, aliasSame),
    ).toBe(true);
    expect(props["evidence"]).toHaveLength(2);
    expect((props["evidence"] as Record<string, unknown>[]).map((e) => e["claim"])).toEqual([
      "[[A]]",
      "[[A]]",
    ]);
  });

  it("removes only the first of two identical links", () => {
    const dup = { finding: "f-a-1111", claim: "[[A]]", stance: "related", weight: "weak" };
    const second = { ...dup, note: "second" };
    const props: Record<string, unknown> = { evidence: [{ ...dup }, second] };
    removeEvidenceLink(props, target, same);
    expect(props["evidence"]).toEqual([second]);
  });

  it.each([
    ["an unknown finding", { ...target, finding: "f-a-9999" }, sourceWithLinks],
    ["an unknown claim", { ...target, claim: "[[C]]" }, sourceWithLinks],
    ["no evidence property", target, () => ({ type: "source" })],
    ["an evidence property that isn't a list", target, () => ({ evidence: "by hand" })],
  ])("leaves the properties unchanged for %s", (_, link, make) => {
    const props: Record<string, unknown> = make();
    const before = structuredClone(props);
    expect(removeEvidenceLink(props, link, same)).toBe(false);
    expect(props).toEqual(before);
  });
});
