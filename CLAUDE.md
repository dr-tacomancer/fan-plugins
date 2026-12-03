# CLAUDE.md

## What this repo is

An Obsidian plugin for tracking research questions, linking what sources report to claims, and
building arguments in Holloway's Friendly Argument Notation (FAN 2023, NASA/TM-20230004423).

**Current state: milestone M6 (evidence matrix + timeline) done, plus a read-only Bases view of
the evidence matrix (ADR-0006).** An npm-workspaces monorepo
(`docs/implementation-plan.md` §2): `packages/fan-core` (pure TypeScript FAN language package, no
Obsidian deps: lexer, parser, validator, formatter and graph, with the TM's examples as fixtures in
`test/fixtures/`, plus host-neutral presentation helpers: tokens, render model, summary, quick
fixes, `FAN-atomic` counting, builder edits), `packages/research-core` (the host-neutral research
model, depending only on `fan-core`: note properties and argument notes' FAN → typed model,
finding ids, evidence edits, `ResearchIndex`, cross-note argument trees and their `FAN-link` and
finding checks, evidence balance and research directions, export, new-note drafts, and the
dashboard, tracker, argument tree, review, findings-builder, evidence matrix, cell detail and
timeline display models, what the matrix's Bases view shows, and which question a note's matrix
opens on),
`packages/obsidian-research` (the plugin, plugin id `fan-research`: reading-view renderer,
CodeMirror 6 highlighting and lint, the FAN panel in Svelte 5, settings, the research index
wiring, the New question/claim/source, Link evidence and Create Bases files commands, the
research dashboard and the tracker panel, the argument builder commands, the argument tree view
and the review panel, the evidence matrix view with its timeline and the `Open evidence matrix`
command, the read-only Bases view of the evidence matrix and its `.base` file, and
the Link-evidence modal's edit mode for changing or removing a link) and `test-vault/`.

Keep anything that doesn't need Obsidian out of the plugin, so a second host (for example a
Logseq plugin) can reuse it: FAN language code in `fan-core`, the research model (types, property
parsing, finding ids, evidence edits, `ResearchIndex`, and the figures, wording and actions the
views show) in `packages/research-core` (ADR-0005,
plan §4.5). Neither core imports `obsidian`; hosts supply storage, link resolution, an argument
note's `fan` text and change events. Core edits and diagnostics are offsets into FAN text. Plugin modules that don't import `obsidian` (`src/fan/fences.ts`,
`noteDiagnostics.ts`, `noteResearch.ts`, `editorExtension.ts`, `src/model/folders.ts`, `templates.ts`, `text.ts`,
`src/bases.ts`, `src/model/argumentNote.ts`) are unit-tested in `packages/obsidian-research/test/`, which also checks that
`test-vault/`'s sample data indexes without problems; the `obsidian` glue (`codeBlock.ts`,
`views/`, `modals/`, `commands.ts`, `argumentCommands.ts`, `settings.ts`, `main.ts`) is checked by hand in `test-vault/`.

### Commands

- `npm run build` type-checks the plugin and bundles `packages/obsidian-research/main.js` with
  esbuild (`esbuild.config.mjs`).
- `npm run dev` watches and rebuilds, copying `main.js`, `manifest.json` and `styles.css` into
  `test-vault/.obsidian/plugins/fan-research/` (copies, not symlinks: file events don't fire
  through symlinks on macOS). Install the community "Hot Reload" plugin in the test vault to
  reload on rebuild.
- `npm test` runs Vitest across all packages (root `vitest.config.mts`, one project per package);
  `npx vitest run <path>` runs one file.
- `npm run coverage:report` runs Vitest with istanbul coverage and writes `coverage-report.txt`
  (statements, lines, functions, branches, operands of `&&`/`||`/`??` reached, diagnostic codes
  the tests expect, untested files). Report only: it never fails on low coverage. The script is
  `scripts/coverage_report.py` (Python 3.9+, stdlib); its tests run with
  `python3 -m unittest discover -s scripts`.
- `npm run typecheck` runs `tsc` in every package, and `svelte-check` for the plugin's components. Shared compiler options are in
  `tsconfig.base.json` (strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`).
- Releasing: `npm version <x.y.z> --workspace obsidian-research` updates the package version,
  `manifest.json` and `versions.json` (`scripts/version-bump.ts`). npm does not commit or tag
  for a workspace, so commit those files and create the tag yourself: a plain `x.y.z` tag (no
  "v"). Pushing the tag runs `.github/workflows/release.yml`, which checks the tag against the
  manifest and creates a draft release with the three plugin files for you to publish.
  `.github/workflows/ci.yml` runs format, lint, typecheck,
  test and build on every push to `main` and every pull request.

### Formatting and docstrings

- `npm install` installs Prettier and ESLint and points git at `.githooks/` (via the `prepare`
  script).
- `npm run format` formats every file; `npm run format:check` checks without writing.
- `npm run lint` checks TSDoc docstrings in `packages/**/*.ts` (`eslint.config.mjs`: module and
  declaration docstrings required, `@param`/`@returns`/`@throws` on the public API, no `{type}`
  syntax, `@param name - text`, tag order, TODOs must link an issue). Rules no published plugin
  covers live in `eslint/house-rules.mjs`. The same command runs the `eslint-plugin-obsidianmd`
  recommended rules (type-checked) on `packages/obsidian-research` only.
- The pre-commit hook runs `prettier --check .` and then `eslint .`, and blocks the commit if
  either fails.
- `design/mockups/*.dc.html` and `canvas.json` are excluded (`.prettierignore`): the design canvas
  runtime owns them.

## Where the design lives

- `docs/implementation-plan.md` — the spec: architecture, vault data model, validator diagnostic
  codes, views, milestones (M0–M7). Read the relevant section before implementing anything.
- `CONTEXT.md` — the domain glossary. Use its terms exactly and avoid the listed `_Avoid_` synonyms
  (e.g. **weight** is for evidence links, **strength** is only FAN reasoning strength;
  **assessment** is a claim judgement, **evaluation** is a kind of source).
- `docs/adr/` — recorded decisions. Don't contradict an ADR without proposing a new one.
- `design/mockups/` — UI mockups as Design Component `.dc.html` files. They need the design
  canvas runtime and won't open directly in a browser; the live canvas is linked in
  `design/mockups/README.md`. Sample data there is invented.

## Invariants that span the design

- **Plain text is the source of truth.** All data is Markdown plus YAML frontmatter; the plugin
  derives an in-memory index and never keeps its own database. Flat properties must stay
  queryable by Bases/Dataview without the plugin (ADR-0004).
- **FAN text stays valid FAN.** Plugin conventions use FAN's own constructs (labels, `%` comments),
  never new syntax.
- **One atomic argument per note** (ADR-0001). Compound arguments are trees of notes linked by
  `parent` + `supports`/`addresses`; children are found by reverse lookup, never stored on the parent.
- **Findings are separate from evidence links** (ADR-0002). Finding ids (`f-<citekey>-<n>`) are
  global, opaque, never reused or rewritten; other labels are note-local and resolve via the
  `parent` chain. Export rewrites note-local labels to tree paths like `{C1.P2.P1}` (ADR-0003).
- **Links are stored on one side only**; the reverse direction is a lookup.
- **Automate syntax, assist judgment.** FAN syntax rules (1–7, E) are validated mechanically with
  stable diagnostic codes (`FAN-4a`, `FAN-ref`, …); semantic rules A–D are only review-checklist
  items. The plugin never auto-edits an argument's reasoning (no generated negations, no automatic
  conclusion sync).
- `fan-core` is text-in, data-out with no runtime dependencies; TM examples become its test fixtures
  and are the spec.
- UI uses Obsidian CSS variables only; desktop-only for v1.

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues on `dr-tacomancer/fan-plugins`, managed with the `gh` CLI.
See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`,
`wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `CONTEXT.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
