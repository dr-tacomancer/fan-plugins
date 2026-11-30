/**
 * Checks that the core packages stay host-neutral (row 31, ADR-0005): no file in
 * `research-core/src` or `fan-core/src` imports anything but its own modules, except that
 * `research-core` may import `fan-core`, which is host-neutral too.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** The source folders that must not depend on a host, with the packages each may import. */
const CORES: [dir: string, allowed: string[]][] = [
  [join(__dirname, "..", "..", "research-core", "src"), ["fan-core"]],
  [join(__dirname, "..", "..", "fan-core", "src"), []],
];

/** `import … from "x"`, `export … from "x"`, `import("x")` and `require("x")` specifiers. */
const SPECIFIER =
  /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|^\s*import\s+)["']([^"']+)["']/gm;

describe.each(CORES)("%s", (dir, allowed) => {
  const files = readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) =>
    f.endsWith(".ts"),
  );

  it("has source files to check", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it.each(files)("%s imports only relative modules and allowed cores", (file) => {
    const text = readFileSync(join(dir, file), "utf8");
    const external = [...text.matchAll(SPECIFIER)]
      .map((m) => m[1]!)
      .filter((s) => !s.startsWith("./") && !s.startsWith("../") && !allowed.includes(s));
    expect(external).toEqual([]);
  });
});
