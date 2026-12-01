/**
 * Tests for the evidence matrix's timeline model: one dot per evidence link at its source's year,
 * the year axis up to the current year, sources without a year, and the factual caption.
 */
import { describe, expect, it } from "vitest";
import { timelineModel } from "../src/timeline";
import { argumentVault, CLAIM, load, n, withNotes } from "./argumentVault";

const C = `${CLAIM}.md`;

/** One evidence link of a test source. */
interface TestLink {
  /** Its stance. */
  stance: string;
  /** Its finding's text; defaults to the source name and the link's position. */
  text?: string;
}

/**
 * A source note with one finding per link, all linking to the sample claim.
 *
 * @param name - The basename, also used as the citekey.
 * @param props - Further properties, such as `year` or `source-type`.
 * @param links - The evidence links, in written order.
 * @returns The note input.
 */
function source(
  name: string,
  props: Record<string, unknown>,
  links: TestLink[],
): ReturnType<typeof n> {
  return n(name, {
    type: "source",
    citekey: name,
    ...props,
    findings: links.map((l, i) => ({ id: `f-${name}-${i}`, text: l.text ?? `${name} ${i}` })),
    evidence: links.map((l, i) => ({
      finding: `f-${name}-${i}`,
      claim: `[[${CLAIM}]]`,
      stance: l.stance,
      weight: "moderate",
    })),
  });
}

/**
 * The sample vault with its three sources replaced by `sources`.
 *
 * @param sources - The sources to use instead.
 * @returns The loaded index.
 */
function vault(...sources: ReturnType<typeof n>[]): ReturnType<typeof load> {
  const base = argumentVault().filter((x) => !["lee.md", "nair.md", "ortiz.md"].includes(x.id));
  return load(withNotes(base, ...sources));
}

describe("timelineModel", () => {
  it("draws one dot per evidence link, several from one source, in matrix row order", () => {
    const index = load();
    const model = timelineModel(index, C, { currentYear: 2026 })!;
    expect(model.years.map((y) => [y.year, y.dots.map((d) => d.finding.id)])).toEqual([
      [2025, ["f-lee-aaaa", "f-lee-bbbb"]],
      [2026, ["f-nair-dddd", "f-ortiz-cccc"]],
    ]);
  });

  it("gives each dot its stance, source, finding, hover label and the cell it selects", () => {
    const [first] = timelineModel(load(), C, { currentYear: 2026 })!.years[0]!.dots;
    expect(first).toEqual({
      stance: "supports",
      evaluation: false,
      source: { id: "lee.md", citekey: "lee2025" },
      finding: { id: "f-lee-aaaa", text: "Lee & Park observe a recall drop" },
      label: "lee2025: Lee & Park observe a recall drop",
      cell: { source: "lee.md", claim: C },
    });
  });

  it("orders published sources before evaluations within a year, then by citekey", () => {
    const index = vault(
      source("zed", { year: 2024 }, [{ stance: "supports" }]),
      source("eval", { year: 2024, "source-type": "evaluation" }, [{ stance: "supports" }]),
      source("abe", { year: 2024 }, [{ stance: "supports" }]),
    );
    const [year] = timelineModel(index, C, { currentYear: 2024 })!.years;
    expect(year!.dots.map((d) => [d.source.citekey, d.evaluation])).toEqual([
      ["abe", false],
      ["zed", false],
      ["eval", true],
    ]);
  });

  it("shows related links as dots", () => {
    const index = vault(source("rel", { year: 2024 }, [{ stance: "related" }]));
    const [year] = timelineModel(index, C, { currentYear: 2024 })!.years;
    expect(year!.dots.map((d) => d.stance)).toEqual(["related"]);
  });

  it("runs the axis from the earliest linked year to the current year, empty years included", () => {
    const index = vault(source("old", { year: 2020 }, [{ stance: "supports" }]));
    const model = timelineModel(index, C, { currentYear: 2023 })!;
    expect(model.years.map((y) => [y.year, y.dots.length])).toEqual([
      [2020, 1],
      [2021, 0],
      [2022, 0],
      [2023, 0],
    ]);
  });

  it("extends the axis to a source dated after the current year", () => {
    const index = vault(
      source("then", { year: 2025 }, [{ stance: "supports" }]),
      source("soon", { year: 2027 }, [{ stance: "supports" }]),
    );
    const model = timelineModel(index, C, { currentYear: 2026 })!;
    expect(model.years.map((y) => [y.year, y.dots.length])).toEqual([
      [2025, 1],
      [2026, 0],
      [2027, 1],
    ]);
  });

  it("counts sources without a year once each and leaves them off the axis", () => {
    const index = vault(
      source("dated", { year: 2024 }, [{ stance: "supports" }]),
      source("undated", {}, [{ stance: "supports" }, { stance: "contradicts" }]),
      source("undated2", {}, [{ stance: "qualifies" }]),
    );
    const model = timelineModel(index, C, { currentYear: 2024 })!;
    expect(model.years.flatMap((y) => y.dots.map((d) => d.source.citekey))).toEqual(["dated"]);
    expect(model.undatedSources).toBe(2);
    expect(model.undatedNote).toBe("2 linked sources have no year and are left off.");
    expect(model.caption.links).toBe(1);
  });

  it("says one undated source in the singular, and nothing when every source has a year", () => {
    const one = vault(source("undated", {}, [{ stance: "supports" }]));
    expect(timelineModel(one, C, { currentYear: 2024 })!.undatedNote).toBe(
      "1 linked source has no year and is left off.",
    );
    const none = timelineModel(load(), C, { currentYear: 2026 })!;
    expect(none.undatedSources).toBe(0);
    expect(none.undatedNote).toBeUndefined();
  });

  it("captions the link count, the linked year range and the first contradicting year", () => {
    const index = vault(
      source("a", { year: 2019 }, [{ stance: "supports" }]),
      source("b", { year: 2024 }, [{ stance: "contradicts" }, { stance: "supports" }]),
      source("c", { year: 2025 }, [{ stance: "contradicts" }]),
    );
    const { caption } = timelineModel(index, C, { currentYear: 2026 })!;
    expect(caption).toEqual({
      links: 4,
      from: 2019,
      to: 2025,
      firstContradicting: 2024,
      text: "4 links · 2019–2025 · first contradicting link 2024",
    });
  });

  it("leaves the contradicting year out of the caption when nothing contradicts", () => {
    const index = vault(source("a", { year: 2024 }, [{ stance: "supports" }]));
    const { caption } = timelineModel(index, C, { currentYear: 2026 })!;
    expect(caption).toEqual({ links: 1, from: 2024, to: 2024, text: "1 link · 2024" });
  });

  it("shows an empty timeline for a claim with no evidence links", () => {
    const index = load(withNotes(argumentVault(), n("B", { type: "claim", questions: ["[[Q]]"] })));
    expect(timelineModel(index, "B.md", { currentYear: 2026 })).toEqual({
      claim: { id: "B.md", title: "B" },
      years: [],
      undatedSources: 0,
      caption: { links: 0, text: "No dated evidence links yet." },
    });
  });

  it("shows an empty axis when every linked source lacks a year", () => {
    const index = vault(source("undated", {}, [{ stance: "contradicts" }]));
    const model = timelineModel(index, C, { currentYear: 2026 })!;
    expect(model.years).toEqual([]);
    expect(model.undatedSources).toBe(1);
    expect(model.caption).toEqual({ links: 0, text: "No dated evidence links yet." });
  });

  it("returns undefined for a note that isn't a claim", () => {
    const index = load();
    expect(timelineModel(index, "Q.md", { currentYear: 2026 })).toBeUndefined();
    expect(timelineModel(index, "Nope.md", { currentYear: 2026 })).toBeUndefined();
  });
});
