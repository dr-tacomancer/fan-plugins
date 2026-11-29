# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Workflow for new coding work

Always offer the next step and wait for my answer; don't move to it on your own.

1. **Plan.** When I start describing new work we haven't planned, suggest
   `/mattpocock-skills:wayfinder` (multi-session work) or
   `/mattpocock-skills:grill-with-docs` (a single feature).
2. **Spec.** Planning is done when the open questions are answered and I've
   agreed on the approach (or I say something like "that's it" / "sounds right"). Then suggest `/mattpocock-skills:to-spec`.
3. **Tickets.** Once the spec is published, if the work splits into
   independent pieces, suggest `/mattpocock-skills:to-tickets`.
4. **Build.** Suggest `/mattpocock-skills:implement` (from tickets) or
   `/mattpocock-skills:implement-spec` (straight from the spec).

If I skip a stage, don't push it twice.

### Keeping context small

- **Break at stage boundaries.** After `to-spec` or `to-tickets` publishes,
  tell me the work is saved and suggest I `/clear` and start the next stage
  in a fresh session. The spec or ticket is the source of truth; don't rely
  on the planning conversation.
- **Start each stage from the artifact.** In a fresh session, read the spec
  or ticket first and only the files it names. Don't re-derive decisions
  that are already recorded in the spec, ADRs, or CONTEXT.md.
- **Hand off mid-stage.** If a stage runs long and isn't finished, suggest
  `/mattpocock-skills:handoff` so I can continue in a clean session instead
  of compacting.
- **Delegate exploration.** For broad searches ("where is X used", "how does
  Y work"), use a subagent and bring back only the conclusion and file paths.
- **Read narrowly.** Grep before reading; read the relevant range of large
  files, not the whole thing. Don't re-read a file you just edited.
- **One ticket per session** during implementation.

## What this repo is

An Obsidian plugin for tracking research questions, linking what sources report to claims, and
building arguments in Holloway's Friendly Argument Notation (FAN 2023, NASA/TM-20230004423).

**Current state: design only, no code yet.** The root `package.json` only sets up formatting so
far; there is no build, lint or test setup. When scaffolding (milestone M0), follow `docs/implementation-plan.md` §2: an npm-workspaces
monorepo with `packages/fan-core` (pure TypeScript FAN language package, no Obsidian deps),
`packages/obsidian-research` (the plugin), and `test-vault/`. Planned tooling: TypeScript strict,
esbuild, Vitest, ESLint with Obsidian plugin rules, Svelte 5 for views. Update this file with real
commands once they exist.

### Formatting

- `npm install` installs Prettier and points git at `.githooks/` (via the `prepare` script).
- `npm run format` formats every file; `npm run format:check` checks without writing.
- The pre-commit hook runs `prettier --check .` on the whole repo and blocks the commit on failure.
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
