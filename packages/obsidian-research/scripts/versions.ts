/**
 * Pure helpers that keep `manifest.json` and `versions.json` in step for releases.
 *
 * @remarks
 * Obsidian reads `manifest.json` from the release and `versions.json` from the repository to
 * decide which plugin version an older app may install. Both scripts that touch them
 * (`version-bump.ts` and `check-release.ts`) delegate here so the rules are tested once.
 */

/** The parts of `manifest.json` that releases depend on. */
export interface Manifest {
  /** Plugin version, plain `x.y.z` with no leading "v". */
  version: string;
  /** Oldest Obsidian app version this plugin version supports, `x.y.z`. */
  minAppVersion: string;
  /** Any other manifest fields, carried over unchanged. */
  [key: string]: unknown;
}

/** Contents of `versions.json`: plugin version → minimum Obsidian app version. */
export type Versions = Record<string, string>;

/** Updated contents of both release files, as returned by {@link bumpVersion}. */
export interface BumpResult {
  /** The manifest with its `version` replaced. */
  manifest: Manifest;
  /** The versions map with the new version added. */
  versions: Versions;
}

/** Plain semantic version, as Obsidian expects in tags and manifests. */
const PLAIN_VERSION = /^\d+\.\d+\.\d+$/;

/**
 * Return a manifest and versions map updated to a new plugin version.
 *
 * @param manifest - Current `manifest.json` contents. Not mutated.
 * @param versions - Current `versions.json` contents. Not mutated.
 * @param version - New plugin version, plain `x.y.z`.
 * @returns Copies of both files with `version` set and recorded against the manifest's
 *   `minAppVersion`.
 * @throws Error If `version` is not plain `x.y.z`.
 *
 * @example
 * const next = bumpVersion(manifest, versions, "0.2.0");
 */
export function bumpVersion(manifest: Manifest, versions: Versions, version: string): BumpResult {
  if (!PLAIN_VERSION.test(version)) {
    throw new Error(`Version "${version}" must be plain x.y.z.`);
  }
  return {
    manifest: { ...manifest, version },
    versions: { ...versions, [version]: manifest.minAppVersion },
  };
}

/**
 * Check that a git tag can be released with the given manifest and versions map.
 *
 * @param tag - The git tag being released, for example `0.1.0`.
 * @param manifest - Contents of `manifest.json` at that tag.
 * @param versions - Contents of `versions.json` at that tag.
 * @returns One message per problem found; empty when the release is consistent.
 */
export function checkReleaseTag(tag: string, manifest: Manifest, versions: Versions): string[] {
  const problems: string[] = [];
  if (tag !== manifest.version) {
    problems.push(
      `Tag "${tag}" must equal manifest.json version "${manifest.version}" (Obsidian tags have no "v").`,
    );
  }
  if (!(manifest.version in versions)) {
    problems.push(`versions.json has no entry for "${manifest.version}".`);
  }
  return problems;
}
