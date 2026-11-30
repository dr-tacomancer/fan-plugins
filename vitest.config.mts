/**
 * Root Vitest config: runs every workspace package as its own test project.
 *
 * @remarks
 * Coverage is off unless `--coverage` is passed (`scripts/coverage_report.py` does). It uses the
 * istanbul provider because istanbul counts each operand of `&&`, `||` and `??` as its own
 * branch, which the report's "operands reached" section relies on.
 */
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: ["packages/*"],
    coverage: {
      provider: "istanbul",
      include: ["packages/*/src/**/*.ts", "packages/obsidian-research/scripts/*.ts"],
      exclude: ["**/*.test.ts"],
      reporter: ["json"],
      reportsDirectory: "coverage",
      // Vitest skips the coverage files when a test fails unless this is set, and the report
      // script needs them to post a report on a failing run.
      reportOnFailure: true,
    },
  },
});
