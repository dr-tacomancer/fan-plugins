/**
 * Checks selector strength in `styles.css`. Obsidian styles `button:not(.clickable-icon)`, which
 * outranks a single class, so a colour set on a button needs two classes. This reads the
 * selectors only; the colours on screen are checked by hand.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** The stylesheet with its comments removed. */
const CSS = readFileSync(join(__dirname, "..", "styles.css"), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);

/** Every rule's selector list and declarations. */
const rules = [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
  selectors: (match[1] ?? "").split(",").map((s) => s.trim()),
  body: match[2] ?? "",
}));

describe("timeline dot colours", () => {
  it.each([
    ["supports", "--fan-supports"],
    ["contradicts", "--fan-contradicts"],
    ["qualifies", "--text-normal"],
    ["related", "--text-faint"],
  ])("colours a %s dot with %s by a two-class selector", (stance, variable) => {
    const selector = `.fan-matrix-timeline .fan-matrix-${stance}`;
    const rule = rules.find((r) => r.selectors.includes(selector));
    expect(rule?.body).toContain(`color: var(${variable});`);
  });
});
