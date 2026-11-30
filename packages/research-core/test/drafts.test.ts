/**
 * Tests for the host-neutral drafts of new argument notes: name, properties and FAN body
 * (`docs/implementation-plan.md` §4.2).
 */
import { parse, splitArgument } from "fan-core";
import { describe, expect, it } from "vitest";
import {
  counterDefeaterDraft,
  developPremiseDraft,
  noteName,
  rootArgumentDraft,
  splitDraft,
} from "../src/drafts";
import { CLAIM, load } from "./argumentVault";

/** A link maker that writes `[[basename]]`, as a host would. */
const link = (id: string): string => `[[${id.replace(/\.md$/, "")}]]`;

describe("developPremiseDraft", () => {
  it("drafts a child that supports the premise, with a {label} conclusion and no premises", () => {
    expect(developPremiseDraft(load(), "Root.md", "P2", link)).toEqual({
      name: "P2 – Compute savings do not offset the loss",
      properties: {
        type: "argument",
        parent: "[[Root]]",
        supports: "P2",
        "fan-verdict": "unreviewed",
      },
      fan: "believing\n    {P2}\nis justified by these premises\n",
    });
  });

  it("returns undefined for a label that isn't a premise of the argument", () => {
    expect(developPremiseDraft(load(), "Root.md", "D1", link)).toBeUndefined();
    expect(developPremiseDraft(load(), "Q.md", "P1", link)).toBeUndefined();
  });
});

describe("counterDefeaterDraft", () => {
  it("drafts a counter-argument with an empty conclusion, never a negation", () => {
    const draft = counterDefeaterDraft(load(), "Root.md", "D1", link)!;
    expect(draft).toEqual({
      name: "D1 – Retraining preserves recall",
      properties: {
        type: "argument",
        parent: "[[Root]]",
        addresses: "D1",
        "fan-verdict": "unreviewed",
      },
      fan: "% addresses {D1}\nbelieving\n    \nis justified by these premises\n",
    });
    expect(parse(draft.fan).arguments[0]?.conclusion).toBeUndefined();
  });

  it("returns undefined for a label that isn't a defeater of the argument", () => {
    expect(counterDefeaterDraft(load(), "Root.md", "P1", link)).toBeUndefined();
  });
});

describe("rootArgumentDraft", () => {
  it("drafts a root argument whose conclusion is the claim's title", () => {
    expect(rootArgumentDraft(load(), `${CLAIM}.md`, link)).toEqual({
      name: `Argument – ${CLAIM}`,
      properties: { type: "argument", claim: `[[${CLAIM}]]`, "fan-verdict": "unreviewed" },
      fan: `believing\n    ${CLAIM}\nis justified by these premises\n`,
    });
  });

  it("returns undefined for a note that isn't a claim", () => {
    expect(rootArgumentDraft(load(), "Q.md", link)).toBeUndefined();
  });
});

describe("splitDraft", () => {
  it("drafts a child from a split-off argument, keeping its text", () => {
    const text =
      "believing\n  A {C1}\nis justified by these premises\n  B {P1}\n\nbelieving\n  {P1}\nis justified by these premises\n  C\n";
    const doc = parse(text);
    const split = splitArgument(doc, 1)!;
    expect(splitDraft("Root.md", doc, split, link)).toEqual({
      name: "P1 – B",
      properties: {
        type: "argument",
        parent: "[[Root]]",
        supports: "P1",
        "fan-verdict": "unreviewed",
      },
      fan: "believing\n  {P1}\nis justified by these premises\n  C\n",
    });
  });

  it("names a counter-argument after its own conclusion when the note lacks the defeater", () => {
    const doc = parse(
      "believing\n  A\nis justified by these premises\n  B\n% addresses {D1}\nbelieving\n  Not X\nis justified by these premises\n  Y\n",
    );
    expect(splitDraft("Root.md", doc, splitArgument(doc, 1)!, link)).toMatchObject({
      name: "D1 – Not X",
      properties: { addresses: "D1" },
    });
  });

  it("sets neither supports nor addresses when the argument hangs off nothing", () => {
    const doc = parse(
      "believing\n  A\nis justified by these premises\n  B\nbelieving\n  C\nis justified by these premises\n  D\n",
    );
    expect(splitDraft("Root.md", doc, splitArgument(doc, 1)!, link)).toEqual({
      name: "C",
      properties: { type: "argument", parent: "[[Root]]", "fan-verdict": "unreviewed" },
      fan: "believing\n  C\nis justified by these premises\n  D\n",
    });
  });
});

describe("noteName", () => {
  it("drops term marks and characters a file name can't hold", () => {
    expect(noteName("<Sparse attention> is: a/b [x] #1?")).toBe("Sparse attention is a b x 1");
  });

  it("shortens to 60 characters at a word boundary", () => {
    const name = noteName("word ".repeat(30));
    expect(name.length).toBeLessThanOrEqual(60);
    expect(name.endsWith("word…")).toBe(true);
  });
});
