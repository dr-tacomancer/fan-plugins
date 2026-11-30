/**
 * `npm version` hook: copies the package version into `manifest.json` and `versions.json`.
 *
 * @remarks
 * Run from the package directory by the `version` script, where npm sets
 * `npm_package_version` to the new version.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { bumpVersion, type Manifest, type Versions } from "./versions.ts";

const version = process.env["npm_package_version"];
if (!version) {
  throw new Error("npm_package_version is not set; run this through `npm version`.");
}

const manifest = JSON.parse(readFileSync("manifest.json", "utf8")) as Manifest;
const versions = JSON.parse(readFileSync("versions.json", "utf8")) as Versions;
const next = bumpVersion(manifest, versions, version);

writeFileSync("manifest.json", JSON.stringify(next.manifest, null, 2) + "\n");
writeFileSync("versions.json", JSON.stringify(next.versions, null, 2) + "\n");
