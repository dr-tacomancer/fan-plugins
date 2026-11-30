# CLAUDE.md

## What this repo is

An Obsidian plugin for tracking research questions, linking what sources report to claims, and
building arguments in Holloway's Friendly Argument Notation (FAN 2023, NASA/TM-20230004423).

**Current state: design only, no code yet.** The root `package.json` only sets up formatting so
far; there is no build, lint or test setup. When scaffolding (milestone M0), follow `docs/implementation-plan.md` §2: an npm-workspaces
monorepo with `packages/fan-core` (pure TypeScript FAN language package, no Obsidian deps),
`packages/obsidian-research` (the plugin), and `test-vault/`. Planned tooling: TypeScript strict,
esbuild, Vitest, ESLint with Obsidian plugin rules, Svelte 5 for views. Update this file with real
commands once they exist.

### Formatting and docstrings

- `npm install` installs Prettier and ESLint and points git at `.githooks/` (via the `prepare`
  script).
- `npm run format` formats every file; `npm run format:check` checks without writing.
- `npm run lint` checks TSDoc docstrings in `packages/**/*.ts` (`eslint.config.mjs`: module and
  declaration docstrings required, `@param`/`@returns`/`@throws` on the public API, no `{type}`
  syntax, `@param name - text`, tag order, TODOs must link an issue). Rules no published plugin
  covers live in `eslint/house-rules.mjs`. M0 adds the Obsidian rules.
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
