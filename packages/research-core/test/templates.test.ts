/**
 * Tests for placeholder filling in note templates (row 16).
 */
import { describe, expect, it } from "vitest";
import { fillPlaceholders, isoDate } from "../src/templates";

describe("fillPlaceholders", () => {
  it("fills known placeholders, every occurrence", () => {
    expect(
      fillPlaceholders("# {{title}}\n{{date}} {{title}}", { title: "Q-03", date: "2026-11-30" }),
    ).toBe("# Q-03\n2026-11-30 Q-03");
  });

  it("leaves unknown placeholders as written", () => {
    expect(fillPlaceholders("{{title}} {{author}} {{ claim }}", { title: "T" })).toBe(
      "T {{author}} {{ claim }}",
    );
  });

  it("inserts values literally, even ones that look like replacement patterns", () => {
    expect(fillPlaceholders("{{claim}}", { claim: "$& and $1 {{title}}" })).toBe(
      "$& and $1 {{title}}",
    );
  });
});

describe("isoDate", () => {
  it("formats a local date as YYYY-MM-DD", () => {
    expect(isoDate(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});
