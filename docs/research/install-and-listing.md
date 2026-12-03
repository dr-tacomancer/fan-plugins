# Installing the plugin by hand and with BRAT, and listing it later

Research for [issue #29](https://github.com/dr-tacomancer/fan-plugins/issues/29), done 2026-12-03.

## Answer

- **Hand and BRAT installs do not need `manifest.json` at the repo root.** They need a _published_
  GitHub release with `main.js`, `manifest.json` and `styles.css` attached.
  [`release.yml`](../../.github/workflows/release.yml) already builds that release, as a draft.
- **A directory listing does need root files.** The documented requirement is `README.md`,
  `LICENSE` and `manifest.json` in the root of the repository. Ours has the manifest in
  `packages/obsidian-research/`. `versions.json` must be at the root too.
- Nothing about a first release makes a later listing harder, provided the plugin id, the plain
  `x.y.z` tags and the one-plugin-per-repo release list are kept.

Nothing here was tested by installing. No release or tag exists yet.

## Sources and versions read

| Source                                                        | Version read                                          |
| ------------------------------------------------------------- | ----------------------------------------------------- |
| [obsidianmd/obsidian-developer-docs][docs] (docs.obsidian.md) | `da382ee`, 2026-11-25                                 |
| [TfTHacker/obsidian42-brat][brat]                             | `e9484d8` (latest release is 2.2.0; I read `main`)    |
| [obsidianmd/obsidian-releases][releases]                      | `c88d6fb`, 2026-12-03                                 |
| [obsidianmd/eslint-plugin][eslint]                            | `HEAD` on 2026-12-03; 0.6.0 is installed in this repo |

## 1. Hand and BRAT installs

### By hand

Obsidian loads a plugin from `<vault>/.obsidian/plugins/<id>/`
([Build a plugin](https://docs.obsidian.md/Plugins/Getting+started/Build+a+plugin)). So a user:

1. Downloads `main.js`, `manifest.json` and `styles.css` from the release.
2. Puts them in `<vault>/.obsidian/plugins/fan-research/`. The folder name should match the id
   ([Manifest](https://docs.obsidian.md/Reference/Manifest)).
3. Reloads Obsidian, turns community plugins on if needed, and enables **FAN Research**.

### With BRAT

The user runs BRAT's "add a beta plugin for testing" command and enters
`dr-tacomancer/fan-plugins`.

**Where BRAT reads from** (all from the [release assets][brat-utils], never the repo tree):

- It lists `GET /repos/{repo}/releases?per_page=100`, or fetches `releases/tags/{version}` for a
  chosen version ([`grabReleaseFromRepository`][brat-utils]).
- It downloads `manifest.json`, `main.js` and `styles.css` from that release's assets, matched by
  exact file name ([`grabReleaseFileFromRepository`][brat-utils]).
- `manifest.json` must contain `id` and `version`. `main.js` is required. `styles.css` is optional
  ([`BetaPlugins.ts`][brat-plugins]).
- A root `manifest.json` or `manifest-beta.json` is not needed for plugins
  ([developer guide][brat-guide]). The raw-file manifest fetch in the source is for themes.

**Which release it picks:**

- It sorts releases by the version it can extract from the **tag** (`semver.coerce`), highest
  first, not by date.
- **Pre-releases are included** when installing or updating "latest": `addPlugin` asks with
  pre-releases switched on first ([source][brat-plugins]). A chosen version is installed whether or
  not it is a pre-release.
- If the tag and the manifest version differ, the tag wins and BRAT shows a notice.

**Drafts:**

- BRAT's code never checks the `draft` flag.
- Without a token it cannot see drafts: GitHub lists drafts
  [only to users with push access](https://docs.github.com/en/rest/releases/releases#list-releases).
  Until you publish the draft, testers get "no releases available".
- Inferred from the source, not tested: if you add your own token with push access to BRAT, it
  could pick up an unpublished draft as the latest version.

**Other limits:**

- Anonymous users get 60 GitHub API requests an hour ([developer guide][brat-guide]).
- BRAT refuses to install if the app is older than `minAppVersion` (ours is 1.9.0), unless the user
  chose a specific version and allowed incompatible plugins.
- Obsidian's own updater does not handle pre-release version strings well
  ([developer guide][brat-guide]). The docs require `x.y.z` for listed plugins.

## 2. A later community directory listing

### How submission works now

Since [May 12, 2026](https://obsidian.md/blog/future-of-plugins/), you no longer open a pull
request. You sign in at [community.obsidian.md](https://community.obsidian.md) with an Obsidian
account, link GitHub to prove you own the repo, add the repository URL, accept the developer
policies and confirm you will keep supporting it
([Submit your plugin][submit], [Set up and claim](https://docs.obsidian.md/community-directory/set-up-and-claim)).
`community-plugins.json` in `obsidian-releases` still exists, mirrored from the directory.

### Repository layout

- The root must hold `README.md`, `LICENSE` and `manifest.json` ([Submit your plugin][submit]).
- The directory reads `manifest.json` at the head of the default branch, then downloads the
  release whose tag equals its `version` ([Submit your plugin][submit]).
- Obsidian reads `versions.json` from the repo root when a user's app is too old
  ([Versions](https://docs.obsidian.md/Reference/Versions)).
- The submission form takes a repository URL and an owner, with no folder path. Entries in
  [`community-plugins.json`][list] have `id`, `name`, `author`, `description` and `repo` only.
- **Unconfirmed:** I found no statement either way about monorepo subfolders. Treat root files as
  required.

Options, if and when we list:

1. **Move `manifest.json` and `versions.json` to the root** (suggested). One source of truth.
   `release.yml`, `scripts/check-release.ts`, `scripts/version-bump.ts`, `esbuild.config.mjs` and
   `eslint.config.mjs` would need new paths. Users of earlier releases are not affected, because
   installs read release assets.
2. Keep copies at the root with a test that they match.
3. Publish from a separate thin repository, as
   [Harper](https://writewithharper.com/docs/contributors/obsidian) describes. Not suggested: the
   directory now checks that the release matches the source it scans
   ([Manage your plugin](https://docs.obsidian.md/community-directory/manage-entry)), and I could
   not confirm that a thin repository passes. It would also change the repo BRAT users track.

### Manifest

Rules from [Manifest](https://docs.obsidian.md/Reference/Manifest),
[submission requirements](https://docs.obsidian.md/community-directory/submission-requirements-for-plugins)
and the [`validate-manifest` lint rule][validate-manifest], which says it follows the scanner:

| Field           | Rule                                                                                              | Ours                            |
| --------------- | ------------------------------------------------------------------------------------------------- | ------------------------------- |
| `id`            | Lowercase letters and hyphens, unique, no "obsidian", does not end "plugin", fixed once published | `fan-research`: meets the rules |
| `name`          | Unique, short, Basic Latin, no "Obsidian" or "Plugin", not a core feature name                    | `FAN Research`: meets the rules |
| `description`   | 250 characters or fewer, ends with punctuation, no emoji, does not describe itself as a plugin    | Meets the rules                 |
| `version`       | `x.y.z` only                                                                                      | `0.0.1`                         |
| `minAppVersion` | The real minimum                                                                                  | `1.9.0` (see the check below)   |
| `author`        | Required                                                                                          | Present                         |
| `isDesktopOnly` | Required; must be `true` if Node or Electron APIs are used                                        | `true`                          |
| `fundingUrl`    | Only for donation links                                                                           | Absent, correct                 |
| Any other key   | Rejected. Optional keys allowed: `authorUrl`, `fundingUrl`, `helpUrl`                             | None                            |

On 2026-12-03 neither the id `fan-research` nor the name "FAN Research" appeared in
[`community-plugins.json`][list], and
[community.obsidian.md/plugins/fan-research](https://community.obsidian.md/plugins/fan-research)
said "Plugin not found". Neither is reserved until we submit.

### README and licence

- The README must say what the plugin does and how to use it. An excerpt appears on the listing
  ([Submit your plugin][submit]). Ours is only the heading `# fan-plugins`.
- A `LICENSE` is required. Ours is MIT and GitHub detects it as MIT, which avoids the scanner's
  "no recognized license" warning
  ([FAQ](https://docs.obsidian.md/community-directory/faq)).
- Licences of code we use must be followed, "including attribution in the README if required"
  ([policies][policies]). `main.js` bundles the Svelte runtime (MIT), and the minified file
  contains no copyright notice. MIT asks for the notice to travel with copies, so add a third-party
  notice. This is my reading, not legal advice.
- The listing's health score also looks at a contributing guide and a repo description
  ([help](https://obsidian.md/help/community-directory)). The repo description is empty. Neither is
  a stated requirement.

### Release assets and attestations

- `main.js` and `manifest.json` (and `styles.css`) attached to a release tagged with the exact
  version ([Submit your plugin][submit]). The release must be published.
- Build provenance attestations are **recommended**, not required
  ([GitHub Actions guide](https://docs.obsidian.md/Plugins/Releasing/Release+your+plugin+with+GitHub+Actions)).
  A verified attestation shows as a passed check on the listing
  ([help](https://obsidian.md/help/community-directory)). The guide uses `actions/attest@v4` with
  `id-token: write` and `attestations: write`. Our workflow does not attest.

### Automated review

Every release is scanned, not only the first. A new version that fails is removed from search within
24 hours ([blog](https://obsidian.md/blog/future-of-plugins/)). Errors block installation from
within Obsidian; warnings do not
([Submit your plugin][submit], [Manage your plugin](https://docs.obsidian.md/community-directory/manage-entry)).
It checks the manifest, the release assets, the source code and that the build matches.

- It runs the first of the scripts `build`, `build:plugin`, `compile`
  ([FAQ](https://docs.obsidian.md/community-directory/faq)). Our root `build` writes
  `packages/obsidian-research/main.js`. **Unconfirmed:** whether build verification finds it there.
- By the documented configuration it lints source from the plugin root, skipping tests, `scripts/`, `docs/`, `test-vault/`
  and build configs ([scanner configuration][scanner]). My reading: `fan-core` and
  `research-core` would be scanned too, while our `eslint.config.mjs` applies the Obsidian rules only to the plugin package.
- You can preview a scan on any branch with **Review branch**, but only for an existing entry.
- **Unconfirmed:** the scanner's own source is not public to me (`obsidianmd/community-workers`
  returned 404), so layout and build behaviour come from the docs alone.

I ran an approximation locally (the published `recommended` rules over `packages/`):

- Warnings: bare `setTimeout`/`clearTimeout` in `research-core/src/ResearchIndex.ts:212-213`; the
  deprecated `setWarning` in `modals/ConfirmModal.ts:44`; no `getSettingDefinitions()` in
  `settings.ts`.
- Other findings in `research-core` (`matrix.ts:167`, `parseNote.ts:229`) come from rules the
  scanner turns off or lowers to warnings.
- A regex lookbehind in `fan-core/src/lexer.ts:280` is a scanner **error** unless the manifest it
  reads says `isDesktopOnly: true`. This is one more reason the root manifest must be right, and it
  would block a later switch to mobile support for iOS older than 16.4.
- With `minAppVersion: "1.9.0"` set explicitly, `no-unsupported-api` reported nothing.

**Gap in our lint:** `npm run lint` runs from the root, where there is no `manifest.json`. The
installed `no-unsupported-api` rule, by its code, does nothing when it cannot find a `minAppVersion`, so CI does
not currently check ours.

### Developer policies, including network requests

From the [developer policies][policies]:

- **Forbidden:** obfuscated code, ads loaded from the internet, static ads outside the plugin's own
  interface, client-side telemetry, self-updating the plugin or its dependencies.
- **Allowed only if the README says so:** payment or account needed, **network use (name each remote
  service and why)**, file access outside the vault, in-plugin ads, server-side telemetry (with a
  privacy policy), closed source. (The [blog](https://obsidian.md/blog/future-of-plugins/) says
  closed source is not being accepted for now.)
- Also: keep a licence, follow others' licences, respect the Obsidian trademark, no unapproved
  forks.

**We need no network disclosure today.** The source and the built `main.js` contain no `fetch`,
`requestUrl`, `XMLHttpRequest`, `WebSocket` or `sendBeacon`; the URLs in the bundle are XML
namespaces and Svelte error-help links. The scanner also reports behaviour such as clipboard and
vault access on the listing ([help](https://obsidian.md/help/community-directory)); we write to the
clipboard in `argumentCommands.ts`. `npm audit --omit=dev` found 0 vulnerabilities; the full
audit found 7 moderate ones in development tools. **Unconfirmed:** whether the scanner counts those.

The [plugin guidelines](https://docs.obsidian.md/Plugins/Releasing/Plugin+guidelines) add review
habits: no `innerHTML`, no default hotkeys, no extra console logging, sentence case in the UI, CSS
variables instead of inline styles.

## 3. Conclusions

### Before the first hand or BRAT release

Needed:

1. **Publish the draft release** that the workflow creates. Nothing else in `release.yml` has to
   change for installs to work.
2. **Write the README:** what the plugin does, the two install methods above, the minimum Obsidian
   version (1.9.0) and that it is desktop-only.

Worth doing at the same time:

3. Add the Svelte third-party notice.
4. Add attestation to `release.yml` (`id-token: write`, `attestations: write`,
   `actions/attest@v4` on the three files).
5. Make lint check `minAppVersion` (for example, pass it to `no-unsupported-api` from the
   manifest in `eslint.config.mjs`).

The manifest is already at `0.0.1` with a matching `versions.json` entry, so pushing tag `0.0.1`
should pass `check-release.ts`. Not run end to end.

### Avoid, so a listing stays possible

- **Changing the id `fan-research`** after people install it. After listing it cannot change.
- **Tags other than plain `x.y.z`** for plugin releases (no `v`, no suffix).
- **Other GitHub releases in this repo** (for `fan-core` or a Logseq plugin). BRAT ranks every
  release by the version it can extract from the tag, so a tag such as `fan-core-2.0.0` would
  likely win over the plugin and then fail for lack of assets.
- After listing, **leaving a bumped root `manifest.json` on `main` without a published release**:
  Obsidian would look for a release that does not exist. Publish the draft promptly. For a beta,
  do not bump the root manifest ([BRAT guide][brat-guide]).
- Network calls, telemetry or self-update without checking the policies first; Node or Electron
  APIs with `isDesktopOnly: false`; extra manifest keys.

### Before submitting to the directory (later)

Root `manifest.json` and `versions.json`, a full README, attestations, the lint warnings above, a
repo description, and a preview scan once the entry exists.

[docs]: https://github.com/obsidianmd/obsidian-developer-docs/tree/da382ee87130bc0aba10f6309ebc0f67a4ed4da0
[brat]: https://github.com/TfTHacker/obsidian42-brat/tree/e9484d8f74b3b75ef59e33c9c9db139abaf039af
[brat-guide]: https://github.com/TfTHacker/obsidian42-brat/blob/e9484d8f74b3b75ef59e33c9c9db139abaf039af/BRAT-DEVELOPER-GUIDE.md
[brat-utils]: https://github.com/TfTHacker/obsidian42-brat/blob/e9484d8f74b3b75ef59e33c9c9db139abaf039af/src/features/githubUtils.ts
[brat-plugins]: https://github.com/TfTHacker/obsidian42-brat/blob/e9484d8f74b3b75ef59e33c9c9db139abaf039af/src/features/BetaPlugins.ts
[releases]: https://github.com/obsidianmd/obsidian-releases/tree/c88d6fb5ef66340761c01331a594edcd29df745d
[list]: https://github.com/obsidianmd/obsidian-releases/blob/c88d6fb5ef66340761c01331a594edcd29df745d/community-plugins.json
[eslint]: https://github.com/obsidianmd/eslint-plugin
[scanner]: https://github.com/obsidianmd/eslint-plugin/blob/HEAD/docs/configuration.md#community-plugin-scanner-configuration
[validate-manifest]: https://github.com/obsidianmd/eslint-plugin/blob/HEAD/lib/rules/validateManifest.ts
[submit]: https://docs.obsidian.md/Plugins/Releasing/Submit+your+plugin
[policies]: https://docs.obsidian.md/Developer+policies
