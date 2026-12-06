/**
 * Checks the plugin's command names and ids by reading the source, because the modules that
 * register commands import `obsidian` and so can't be loaded in a unit test.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** The plugin's source folder. */
const SRC = join(__dirname, "..", "src");

/** An `id` directly followed by a `name`, as every `addCommand` call writes them. */
const COMMAND = /\bid:\s*(["`])([^"`]+)\1,\s*name:\s*(["`])([^"`]+)\3/g;

/** Every command in the source, as written, so a template's `${kind}` stays unexpanded. */
const commands = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".ts"))
  .flatMap((file) => [...readFileSync(join(SRC, file), "utf8").matchAll(COMMAND)])
  .map((match) => ({ id: match[2] ?? "", name: match[4] ?? "" }));

describe("command names", () => {
  it("do not repeat the plugin's name, which Obsidian already puts in front", () => {
    expect(commands.length).toBeGreaterThan(10);
    expect(commands.filter((c) => c.name.startsWith("FAN:"))).toEqual([]);
  });

  it.each([
    ["insert-${kind}", "Insert ${kind}"],
    ["split-argument", "Split extra argument into child note"],
    ["export-argument", "Export argument as plain text"],
  ])("keeps the id %s, so hotkeys survive, and names it %j", (id, name) => {
    expect(commands.find((c) => c.id === id)?.name).toBe(name);
  });
});
