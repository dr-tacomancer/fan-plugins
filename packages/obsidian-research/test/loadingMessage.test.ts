/**
 * Checks that the plugin's views take their loading wording from `research-core`. This reads the
 * sources, because the view modules import `obsidian` and so can't be loaded in a unit test.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** The plugin's source folder. */
const SRC = join(__dirname, "..", "src");

describe("loading message", () => {
  it("is not written out in any plugin source file", () => {
    const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((file) =>
      /\.(ts|svelte)$/.test(file),
    );
    expect(files.length).toBeGreaterThan(10);
    expect(
      files.filter((file) => readFileSync(join(SRC, file), "utf8").includes("Loading research")),
    ).toEqual([]);
  });
});
