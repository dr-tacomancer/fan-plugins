/**
 * Tests for the evidence matrix's cell detail model: the evidence links in one source × claim
 * cell, their findings, the arguments citing each finding, and the actions offered.
 */
import { describe, expect, it } from "vitest";
import { cellDetailModel } from "../src/matrix";
import { argumentVault, CLAIM, load, n, withNotes } from "./argumentVault";

const C = `${CLAIM}.md`;

describe("cellDetailModel", () => {
  it("describes a cell with one evidence link, its finding and the argument citing it", () => {
    const nair = n("nair", {
      type: "source",
      citekey: "nair2026",
      findings: [{ id: "f-nair-dddd", text: "Nair find retrofits keep recall", locator: "§4" }],
      evidence: [
        {
          finding: "f-nair-dddd",
          claim: `[[${CLAIM}]]`,
          stance: "contradicts",
          weight: "moderate",
          note: "Only on 7B models",
        },
      ],
    });
    const index = load(withNotes(argumentVault(), nair));
    expect(cellDetailModel(index, "Q.md", "nair.md", C)).toEqual({
      source: { id: "nair.md", citekey: "nair2026" },
      claim: { id: C, title: CLAIM },
      evidenceLinks: [
        {
          stance: "contradicts",
          weight: "moderate",
          weightPosition: 2,
          note: "Only on 7B models",
          finding: { id: "f-nair-dddd", text: "Nair find retrofits keep recall", locator: "§4" },
          citingArguments: [
            {
              argument: "Root.md",
              title: "Root",
              role: "defeater",
              conclusion: "C1",
              prefix: "Defeater of C1 in",
            },
          ],
          actions: [
            {
              label: "Edit link",
              action: {
                kind: "edit-evidence-link",
                source: "nair.md",
                finding: "f-nair-dddd",
                claim: C,
              },
            },
            {
              label: "Remove link",
              action: {
                kind: "remove-evidence-link",
                source: "nair.md",
                finding: "f-nair-dddd",
                claim: C,
              },
            },
          ],
        },
      ],
      actions: [{ label: "Open source note", action: { kind: "open-note", note: "nair.md" } }],
    });
  });

  it("lists every link of a cell in the source's written order, leaving out what's missing", () => {
    const index = load();
    const detail = cellDetailModel(index, "Q.md", "lee.md", C);
    // The link actions are checked in the first test; toEqual treats `undefined` as missing.
    expect(detail?.evidenceLinks.map((l) => ({ ...l, actions: undefined }))).toEqual([
      {
        stance: "supports",
        weight: "strong",
        weightPosition: 3,
        finding: { id: "f-lee-aaaa", text: "Lee & Park observe a recall drop", locator: "p. 7" },
        citingArguments: [
          {
            argument: "Child.md",
            title: "Child",
            role: "premise",
            conclusion: "P1",
            prefix: "Premise of P1 in",
          },
        ],
      },
      {
        stance: "contradicts",
        weight: "weak",
        weightPosition: 1,
        finding: { id: "f-lee-bbbb", text: "Long inputs lose recall" },
        citingArguments: [],
      },
    ]);
  });

  it("keeps two links of the same stance apart", () => {
    const lee = n("lee", {
      type: "source",
      citekey: "lee2025",
      findings: [
        { id: "f-lee-aaaa", text: "First" },
        { id: "f-lee-bbbb", text: "Second" },
      ],
      evidence: [
        { finding: "f-lee-bbbb", claim: `[[${CLAIM}]]`, stance: "supports", weight: "weak" },
        { finding: "f-lee-aaaa", claim: `[[${CLAIM}]]`, stance: "supports", weight: "strong" },
      ],
    });
    const index = load(withNotes(argumentVault(), lee));
    const links = cellDetailModel(index, "Q.md", "lee.md", C)?.evidenceLinks ?? [];
    expect(links.map((l) => [l.finding.id, l.weight])).toEqual([
      ["f-lee-bbbb", "weak"],
      ["f-lee-aaaa", "strong"],
    ]);
  });

  it("lists a finding cited in several arguments under each of them", () => {
    const other = n(
      "Another",
      { type: "argument", claim: `[[${CLAIM}]]` },
      `believing
    Recall suffers
is justified by these premises
    Lee & Park observe a recall drop {f-lee-aaaa}
`,
    );
    const index = load(withNotes(argumentVault(), other));
    const [first] = cellDetailModel(index, "Q.md", "lee.md", C)?.evidenceLinks ?? [];
    expect(first?.citingArguments).toEqual([
      { argument: "Another.md", title: "Another", role: "premise", prefix: "Premise in" },
      {
        argument: "Child.md",
        title: "Child",
        role: "premise",
        conclusion: "P1",
        prefix: "Premise of P1 in",
      },
    ]);
  });

  it("offers an empty cell's source and claim to Link evidence, before the source action", () => {
    const index = load(withNotes(argumentVault(), n("B", { type: "claim", questions: ["[[Q]]"] })));
    expect(cellDetailModel(index, "Q.md", "lee.md", "B.md")).toEqual({
      source: { id: "lee.md", citekey: "lee2025" },
      claim: { id: "B.md", title: "B" },
      evidenceLinks: [],
      actions: [
        {
          label: "Link evidence",
          action: { kind: "link-evidence", source: "lee.md", claim: "B.md" },
        },
        { label: "Open source note", action: { kind: "open-note", note: "lee.md" } },
      ],
    });
  });

  it("doesn't offer Link evidence on a cell that has evidence links", () => {
    const detail = cellDetailModel(load(), "Q.md", "lee.md", C);
    expect(detail?.actions).toEqual([
      { label: "Open source note", action: { kind: "open-note", note: "lee.md" } },
    ]);
  });

  it("returns undefined for a cell that isn't in the matrix", () => {
    const notes = withNotes(
      argumentVault(),
      n("Q2", { type: "research-question" }),
      n("X", { type: "claim", questions: ["[[Q2]]"] }),
      n("loner", { type: "source", citekey: "loner", findings: [], evidence: [] }),
    );
    const index = load(notes);
    expect(cellDetailModel(index, "Nope.md", "lee.md", C)).toBeUndefined();
    expect(cellDetailModel(index, `${CLAIM}.md`, "lee.md", C)).toBeUndefined();
    expect(cellDetailModel(index, "Q.md", "lee.md", "X.md")).toBeUndefined();
    expect(cellDetailModel(index, "Q.md", "loner.md", C)).toBeUndefined();
    expect(cellDetailModel(index, "Q.md", "Root.md", C)).toBeUndefined();
  });

  it("uses the weight scale it is given", () => {
    const index = load();
    const links = cellDetailModel(index, "Q.md", "lee.md", C, {
      weights: ["strong", "weak"],
    })?.evidenceLinks;
    expect(links?.map((l) => l.weightPosition)).toEqual([1, 2]);
  });
});
