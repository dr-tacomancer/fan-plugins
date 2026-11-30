/**
 * Tests for the release version helpers in `versions.ts`.
 */
import { describe, expect, it } from "vitest";
import { bumpVersion, checkReleaseTag } from "./versions.ts";

const manifest = { id: "fan-research", version: "0.0.1", minAppVersion: "1.9.0" };

describe("bumpVersion", () => {
  it("sets the manifest version and records it against minAppVersion", () => {
    const result = bumpVersion(manifest, { "0.0.1": "1.9.0" }, "0.1.0");
    expect(result.manifest).toEqual({ ...manifest, version: "0.1.0" });
    expect(result.versions).toEqual({ "0.0.1": "1.9.0", "0.1.0": "1.9.0" });
  });

  it("does not mutate its inputs", () => {
    const versions = { "0.0.1": "1.9.0" };
    bumpVersion(manifest, versions, "0.1.0");
    expect(manifest.version).toBe("0.0.1");
    expect(versions).toEqual({ "0.0.1": "1.9.0" });
  });

  it("rejects a version that is not plain x.y.z", () => {
    expect(() => bumpVersion(manifest, {}, "v0.1.0")).toThrow(/x\.y\.z/);
    expect(() => bumpVersion(manifest, {}, "0.1")).toThrow(/x\.y\.z/);
  });
});

describe("checkReleaseTag", () => {
  const versions = { "0.0.1": "1.9.0" };

  it("returns no problems when tag, manifest and versions agree", () => {
    expect(checkReleaseTag("0.0.1", manifest, versions)).toEqual([]);
  });

  it("reports a tag that differs from the manifest version", () => {
    expect(checkReleaseTag("v0.0.1", manifest, versions)).toEqual([
      'Tag "v0.0.1" must equal manifest.json version "0.0.1" (Obsidian tags have no "v").',
    ]);
  });

  it("reports a manifest version missing from versions.json", () => {
    expect(checkReleaseTag("0.0.1", manifest, {})).toEqual([
      'versions.json has no entry for "0.0.1".',
    ]);
  });
});
