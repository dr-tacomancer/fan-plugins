/**
 * Root Vitest config: runs every workspace package as its own test project.
 */
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: ["packages/*"],
  },
});
