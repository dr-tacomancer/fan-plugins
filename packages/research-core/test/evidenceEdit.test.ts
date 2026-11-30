/**
 * Tests for the evidence edits: adding findings and evidence links to a properties object.
 */
import { describe, expect, it } from "vitest";
import { addFinding, linkEvidence } from "../src/evidenceEdit";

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
