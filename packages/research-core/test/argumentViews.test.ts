/**
 * Tests for what the argument views show: the argument-based research directions, the
 * dashboard's argument summaries, the argument tree, the review checklist and the FAN panel's
 * findings builder (`docs/implementation-plan.md` §5.2, mockups 1–3).
 */
import { describe, expect, it } from "vitest";
import { argumentTreeModel, findingsBuilderModel, reviewModel } from "../src/argumentViews";
import { dashboardModel } from "../src/views";
import { CLAIM, ROOT_FAN, argumentVault, load, n, withNotes } from "./argumentVault";

const OPTIONS = { currentYear: 2026 };
const CLAIM_ID = `${CLAIM}.md`;

describe("argument directions", () => {
  it("lists open defeaters and bare premises across the tree, in tree order", () => {
    const directions = load().directions("Q.md", OPTIONS);
    expect(
      directions
        .filter((d) => d.kind === "open-defeater" || d.kind === "bare-premise")
        .map((d) =>
          d.kind === "open-defeater" || d.kind === "bare-premise"
            ? [d.kind, d.argument, d.label]
            : [],
        ),
    ).toEqual([
      ["open-defeater", "Root.md", "D1"],
      ["open-defeater", "Root.md", "f-nair-dddd"],
      ["bare-premise", "Child.md", "P1"],
      ["bare-premise", "Root.md", "P2"],
    ]);
  });

  it("flags a contradicting finding no defeater or counter-argument mentions", () => {
    const directions = load().directions("Q.md", OPTIONS);
    // f-nair-dddd is a defeater and f-ortiz-cccc is cited in a counter-argument.
    expect(directions.filter((d) => d.kind === "unaddressed-contradiction")).toEqual([
      {
        kind: "unaddressed-contradiction",
        claim: CLAIM_ID,
        finding: "f-lee-bbbb",
        source: "lee.md",
        roots: ["Root.md"],
      },
    ]);
  });

  it("raises no unaddressed contradiction for a claim with no root argument", () => {
    const vault = argumentVault().filter(
      (x) => !["Root.md", "Child.md", "Counter.md"].includes(x.id),
    );
    expect(
      load(vault)
        .directions("Q.md", OPTIONS)
        .map((d) => d.kind),
    ).not.toContain("unaddressed-contradiction");
  });

  it("orders directions by kind: argument gaps first, assessment mismatches last", () => {
    const vault = withNotes(
      argumentVault(),
      n(CLAIM, { type: "claim", questions: ["[[Q]]"], assessment: "accepted" }),
    );
    const kinds = load(vault)
      .directions("Q.md", { currentYear: 2031 })
      .map((d) => d.kind);
    expect([...new Set(kinds)]).toEqual([
      "open-defeater",
      "bare-premise",
      "stale",
      "unaddressed-contradiction",
      "assessment-mismatch",
    ]);
  });

  it("words the new directions with their actions, and counts them on the card", () => {
    const model = dashboardModel(load(), "Q.md", OPTIONS)!;
    const rows = model.directions;
    expect(model.cards.find((c) => c.label === "Directions")?.value).toBe(rows.length);
    expect(rows[0]).toMatchObject({
      kind: "open-defeater",
      text: "Open defeater {D1} in “Root”: Retraining preserves recall",
      actions: [
        {
          label: "Counter defeater",
          action: { kind: "counter-defeater", argument: "Root.md", label: "D1" },
        },
        {
          label: "Promote to claim",
          action: {
            kind: "promote-to-claim",
            text: "Retraining preserves recall",
            claim: CLAIM_ID,
          },
        },
        { label: "Open argument", action: { kind: "open-note", note: "Root.md" } },
      ],
    });
    expect(rows.find((r) => r.kind === "bare-premise")).toMatchObject({
      text: "Bare premise {P1} in “Child”: Our evaluation reproduced it at <long context>",
      actions: [
        {
          label: "Develop premise",
          action: { kind: "develop-premise", argument: "Child.md", label: "P1" },
        },
        {
          label: "Promote to claim",
          action: {
            kind: "promote-to-claim",
            text: "Our evaluation reproduced it at long context",
            claim: CLAIM_ID,
          },
        },
        { label: "Open argument", action: { kind: "open-note", note: "Child.md" } },
      ],
    });
    expect(rows.find((r) => r.kind === "unaddressed-contradiction")).toMatchObject({
      text: `“Long inputs lose recall” (lee2025) contradicts “${CLAIM}”, but no argument addresses it`,
      actions: [
        {
          label: "Add as defeater to “Root”",
          action: { kind: "add-defeater", argument: "Root.md", finding: "f-lee-bbbb" },
        },
        { label: "Open source", action: { kind: "open-note", note: "lee.md" } },
      ],
    });
  });
});

describe("promote to claim", () => {
  /**
   * The action kinds of each direction row of a kind.
   *
   * @param notes - The vault.
   * @param kind - The direction kind.
   * @returns One list of action kinds per row.
   */
  const actionKinds = (notes: ReturnType<typeof argumentVault>, kind: string) =>
    dashboardModel(load(notes), "Q.md", OPTIONS)!
      .directions.filter((r) => r.kind === kind)
      .map((r) => r.actions.map((a) => a.action.kind));

  it("drops FAN term marks from the text, since it becomes a note name", () => {
    const vault = withNotes(
      argumentVault(),
      n(
        "Root",
        { type: "argument", claim: `[[${CLAIM}]]` },
        ROOT_FAN.replace("Recall degrades {P1}", "Recall /degrades/ at <long context> {P9}"),
      ),
    );
    const row = dashboardModel(load(vault), "Q.md", OPTIONS)!.directions.find((r) =>
      r.text.includes("{P9}"),
    );
    expect(row?.actions.find((a) => a.action.kind === "promote-to-claim")?.action).toEqual({
      kind: "promote-to-claim",
      text: "Recall degrades at long context",
      claim: CLAIM_ID,
    });
  });

  it("isn't offered for a premise that only refers to a label", () => {
    const vault = withNotes(
      argumentVault(),
      n(
        "Root",
        { type: "argument", claim: `[[${CLAIM}]]` },
        ROOT_FAN.replace("Compute savings do not offset the loss {P2}", "{P1}"),
      ),
    );
    const refRow = dashboardModel(load(vault), "Q.md", OPTIONS)!.directions.find(
      (r) => r.kind === "bare-premise" && r.text.endsWith(": {P1}"),
    );
    expect(refRow?.actions.map((a) => a.action.kind)).toEqual(["open-note"]);
  });

  it("isn't offered for an unaddressed contradiction", () => {
    expect(actionKinds(argumentVault(), "unaddressed-contradiction")).toEqual([
      ["add-defeater", "open-note"],
    ]);
  });
});

describe("dashboard argument rows", () => {
  it("summarise each root argument's whole tree", () => {
    const claim = dashboardModel(load(), "Q.md", OPTIONS)!.claims[0]!;
    expect(claim.arguments).toEqual([
      {
        id: "Root.md",
        title: "Root",
        verdict: "needs-work",
        strength: "justified",
        barePremises: 2,
        openDefeaters: 2,
        detail: "justified · 2 bare premises · 2 open defeaters",
      },
    ]);
  });

  it("show no counts for a root argument without parsed FAN", () => {
    const vault = withNotes(
      argumentVault(),
      n("Root", { type: "argument", claim: `[[${CLAIM}]]` }),
    );
    const row = dashboardModel(load(vault), "Q.md", OPTIONS)!.claims[0]!.arguments[0]!;
    expect(row).toEqual({
      id: "Root.md",
      title: "Root",
      verdict: "unreviewed",
      detail: "no FAN yet",
    });
  });
});

describe("argumentTreeModel", () => {
  it("shows the tree with statuses, notes, findings and actions", () => {
    const model = argumentTreeModel(load(), "Root.md")!;
    expect(model.title).toBe("Root");
    const root = model.node;
    expect(root).toMatchObject({
      note: "Root.md",
      label: "C1",
      conclusion: "Sparse attention is unsuitable for <long context>",
      reasoning: "justified by these premises (non-deductive)",
      verdict: "needs-work",
    });
    expect(root.premises.map((p) => [p.label, p.status, p.actions.map((a) => a.label)])).toEqual([
      ["P1", "developed", []],
      ["P2", "bare", ["Develop premise"]],
    ]);
    const child = root.premises[0]!.children[0]!;
    expect(child.note).toBe("Child.md");
    expect(child.premises[0]).toMatchObject({
      status: "developed",
      finding: {
        id: "f-lee-aaaa",
        text: "Lee & Park observe a recall drop",
        citekey: "lee2025",
        source: "lee.md",
      },
    });
    expect(root.defeaters.map((d) => [d.label, d.status, d.actions.map((a) => a.action)])).toEqual([
      ["D1", "open", [{ kind: "counter-defeater", argument: "Root.md", label: "D1" }]],
      ["D2", "addressed", []],
      [
        "f-nair-dddd",
        "open",
        [{ kind: "counter-defeater", argument: "Root.md", label: "f-nair-dddd" }],
      ],
    ]);
    expect(root.defeaters[2]?.finding?.citekey).toBe("nair2026");
    expect(root.defeaters[1]!.counters[0]).toMatchObject({
      note: "Counter.md",
      conclusion: "The drop also appears on real workloads",
    });
  });

  it("shows a reference conclusion as its label", () => {
    const child = argumentTreeModel(load(), "Child.md")!.node;
    expect(child.conclusion).toBe("{P1}");
  });

  it("keeps an unknown finding label without a finding", () => {
    const vault = withNotes(
      argumentVault(),
      n(
        "Root",
        { type: "argument", claim: `[[${CLAIM}]]` },
        ROOT_FAN.replace("f-nair-dddd", "f-gone-zzzz"),
      ),
    );
    const defeater = argumentTreeModel(load(vault), "Root.md")!.node.defeaters[2]!;
    expect(defeater.label).toBe("f-gone-zzzz");
    expect(defeater.finding).toBeUndefined();
  });

  it("returns undefined for a note without a parsed argument", () => {
    expect(argumentTreeModel(load(), "Q.md")).toBeUndefined();
  });
});

describe("reviewModel", () => {
  it("lists the review items of a note's argument and its verdict", () => {
    const model = reviewModel(load(), "Root.md")!;
    expect(model.verdict).toBe("needs-work");
    expect(model.items.map((i) => i.rule)).toEqual(["A", "B", "C.b", "D"]);
    expect(model.items[0]?.chunks).toEqual(["Sparse attention is unsuitable for <long context>"]);
  });

  it("adds the counter-argument item for a note that addresses a defeater", () => {
    const model = reviewModel(load(), "Counter.md")!;
    expect(model.items.at(-1)).toMatchObject({
      rule: "counter",
      question: expect.stringContaining("The drop appears only on synthetic benchmarks"),
    });
  });

  it("returns undefined for a note without a parsed argument", () => {
    expect(reviewModel(load(), "Q.md")).toBeUndefined();
  });
});

describe("findingsBuilderModel", () => {
  it("lists the root claim's supporting and contradicting findings, once each", () => {
    const model = findingsBuilderModel(load(), "Child.md")!;
    expect(model.claim).toBe(CLAIM_ID);
    expect(model.premises.map((f) => [f.id, f.cited])).toEqual([["f-lee-aaaa", true]]);
    expect(model.defeaters.map((f) => [f.id, f.cited])).toEqual([
      ["f-lee-bbbb", false],
      ["f-nair-dddd", false],
      ["f-ortiz-cccc", false],
    ]);
  });

  it("leaves out qualifies and related links", () => {
    const vault = withNotes(
      argumentVault(),
      n("q", {
        type: "source",
        citekey: "q",
        findings: [{ id: "f-q-1111", text: "Q" }],
        evidence: [
          { finding: "f-q-1111", claim: `[[${CLAIM}]]`, stance: "qualifies", weight: "weak" },
        ],
      }),
    );
    const model = findingsBuilderModel(load(vault), "Root.md")!;
    expect([...model.premises, ...model.defeaters].map((f) => f.id)).not.toContain("f-q-1111");
  });

  it("returns undefined when the note's tree reaches no claim", () => {
    const vault = withNotes(argumentVault(), n("Loose", { type: "argument" }, ROOT_FAN));
    expect(findingsBuilderModel(load(vault), "Loose.md")).toBeUndefined();
  });
});
