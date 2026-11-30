/**
 * Tests for exporting a compound argument as one FAN document (`docs/implementation-plan.md`
 * §4.2, ADR-0003).
 */
import { parse } from "fan-core";
import { describe, expect, it } from "vitest";
import { exportArgument } from "../src/exportArgument";
import { CHILD_FAN, CLAIM, ROOT_FAN, argumentVault, load, n, withNotes } from "./argumentVault";

const EXPECTED = `with these bindings
    <long context> : inputs exceeding 32k tokens

believing
    Sparse attention is unsuitable for <long context> {C1}
is justified by these premises
    Recall degrades {P1}
    Compute savings do not offset the loss {P2}
unless
    Retraining preserves recall {D1}
    The drop appears only on synthetic benchmarks {D2}
    Nair find retrofits keep recall {f-nair-dddd}

believing
    {P1}
is justified by these premises
    Lee & Park observe a recall drop {f-lee-aaaa}
    Our evaluation reproduced it at <long context> {P1.P1}

% addresses {D2}
believing
    The drop also appears on real workloads {D2.C}
is justified by these premises
    Ortiz report it on production logs {f-ortiz-cccc}
`;

describe("exportArgument", () => {
  it("joins the tree depth-first, qualifies child labels and merges bindings at the top", () => {
    expect(exportArgument(load(), "Root.md")).toEqual({ ok: true, text: EXPECTED, warnings: [] });
  });

  it("produces FAN whose labels all resolve", () => {
    const result = exportArgument(load(), "Root.md");
    const doc = parse(result.ok ? result.text : "");
    expect(doc.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("nests prefixes down the tree and points references at the parent's qualified label", () => {
    const vault = withNotes(
      argumentVault(),
      n(
        "Grand",
        { type: "argument", parent: "[[Child]]", supports: "P1" },
        "believing\n    {P1}\nis justified by these premises\n    The benchmark was 64k {Q1}\n",
      ),
    );
    const result = exportArgument(load(vault), "Root.md");
    expect(result.ok).toBe(true);
    const text = result.ok ? result.text : "";
    expect(text).toContain(
      "    Our evaluation reproduced it at <long context> {P1.P1}\n\nbelieving\n    {P1.P1}\nis justified by these premises\n    The benchmark was 64k {P1.P1.Q1}\n\n% addresses {D2}",
    );
    expect(parse(text).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("warns about a term bound two ways and keeps the first binding", () => {
    const vault = withNotes(
      argumentVault(),
      n(
        "Child",
        { type: "argument", parent: "[[Root]]", supports: "P1" },
        `with these bindings\n    <Long context> : inputs over 64k tokens\n${CHILD_FAN}`,
      ),
    );
    const result = exportArgument(load(vault), "Root.md");
    expect(result).toMatchObject({
      ok: true,
      warnings: [
        "<long context> is bound to “inputs exceeding 32k tokens” in “Root” and to “inputs over 64k tokens” in “Child”; the export keeps the first.",
      ],
    });
    expect(
      result.ok &&
        result.text.startsWith(
          "with these bindings\n    <long context> : inputs exceeding 32k tokens\n\nbelieving",
        ),
    ).toBe(true);
    expect(result.ok && result.text.includes("64k")).toBe(false);
  });

  it("stops when a qualified label clashes, naming both labels", () => {
    const vault = withNotes(
      argumentVault(),
      n(
        "Root",
        { type: "argument", claim: `[[${CLAIM}]]` },
        ROOT_FAN.replace("    Compute savings", "    Latency grows {P1.P1}\n    Compute savings"),
      ),
    );
    expect(exportArgument(load(vault), "Root.md")).toEqual({
      ok: false,
      error: "{P1.P1} in “Root” and {P1} in “Child” both become {P1.P1}; rename one of them.",
    });
  });

  it("fails for a note without a parsed argument", () => {
    expect(exportArgument(load(), "Q.md")).toEqual({
      ok: false,
      error: "“Q” has no FAN argument to export.",
    });
  });
});
