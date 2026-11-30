/**
 * CI release guard: fails unless the pushed tag matches `manifest.json` and `versions.json`.
 *
 * @remarks
 * Usage: `node scripts/check-release.ts <tag>`, from the package directory.
 */
import { readFileSync } from "node:fs";
import { checkReleaseTag, type Manifest, type Versions } from "./versions.ts";

const tag = process.argv[2] ?? "";
const manifest = JSON.parse(readFileSync("manifest.json", "utf8")) as Manifest;
const versions = JSON.parse(readFileSync("versions.json", "utf8")) as Versions;
const problems = checkReleaseTag(tag, manifest, versions);

for (const problem of problems) console.error(problem);
process.exitCode = problems.length > 0 ? 1 : 0;
