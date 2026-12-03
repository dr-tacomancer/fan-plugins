# Implementation plan: research tracker + FAN arguments for Obsidian

Status: draft · 2026-11-29 · design references: [`design/mockups/`](../design/mockups/) ·
vocabulary: [`CONTEXT.md`](../CONTEXT.md) · decisions: [`docs/adr/`](adr/)

## 1. Goals and guiding principles

The plugin tracks research questions, links sources to claims as typed evidence, and helps build
arguments in Holloway's Friendly Argument Notation (FAN 2023, NASA/TM-20230004423).

Principles that shape every decision below:

1. **Plain text is the source of truth.** Everything is ordinary Markdown and YAML frontmatter.
   The vault stays readable with the plugin uninstalled, and flat properties stay queryable with
   Bases or Dataview. Findings and evidence links are nested lists, read and written through the
   plugin ([ADR-0004](adr/0004-readable-not-fully-queryable.md)).
2. **FAN text stays valid FAN.** Plugin-specific conventions are expressed with FAN's own
   constructs (labels, `%` comments), never with new syntax. Exported arguments need no cleanup.
3. **Parse, don't own.** The plugin derives an index from the vault; it never keeps a private
   database that can drift from the notes.
4. **Respect the theme.** All UI uses Obsidian's CSS variables, so it follows whatever theme the
   vault uses. The mockups show the default dark appearance.
5. **Automate syntax, assist judgment.** FAN's syntax rules (1–7, E) are checked mechanically.
   Semantic rules (A–D) become review checklist items, matching Holloway's position that they are
   enforced manually.
6. **Keep the host thin.** Obsidian is the first host, not the only one. Anything that doesn't need
   the host's API lives in a host-neutral package, so a later port (for example to Logseq) reuses
   the FAN language and the research model and only writes its own storage, views and commands
   ([ADR-0005](adr/0005-host-neutral-research-core.md)).

## 2. Repository layout

`fan-plugins` becomes a small npm-workspaces monorepo. The FAN language and the research model each
live in their own package, free of Obsidian dependencies, so they can be tested in isolation and
reused by another host (a Logseq plugin, a VS Code extension or a CLI linter). Each host is its
own package that depends on the two cores.

```
fan-plugins/
├── packages/
│   ├── fan-core/                 # FAN 2023 language: lexer, parser, AST, validator, formatter
│   │   ├── src/
│   │   └── test/fixtures/        # every valid/invalid example from the TM
│   ├── research-core/            # research model: types, property parsing, finding ids,
│   │                             #   evidence edits, ResearchIndex, argument trees, export,
│   │                             #   note drafts, templates (§4.5); depends on fan-core
│   └── obsidian-research/        # the Obsidian plugin (first host)
│       ├── src/
│       ├── manifest.json
│       ├── versions.json
│       ├── styles.css
│       └── esbuild.config.mjs
│   # a later host, e.g. logseq-research/, sits beside obsidian-research/
├── test-vault/                   # sample vault (the sparse-attention example) for manual QA
├── design/mockups/               # UI mockups (design canvas sources)
├── docs/
└── package.json                  # workspaces, shared scripts (build, test, lint)
```

Tooling: TypeScript (strict), esbuild (as in the official sample-plugin template), Vitest, ESLint
with the Obsidian plugin lint rules, and a GitHub Actions workflow that builds and attaches
`main.js`, `manifest.json` and `styles.css` to a draft release for each version tag. The release
job first checks the tag against `manifest.json` and `versions.json`; `npm version` keeps those
two files in step.

## 3. `fan-core`: the language package

Pure TypeScript with no runtime dependencies. Every function takes text in and returns data out.

```
fan-core/src/
├── lexer.ts        # text → chunks
├── parser.ts       # chunks → AST (blocks, arguments)
├── ast.ts          # types
├── validate.ts     # syntax rules → Diagnostic[]
├── graph.ts        # labels → compound-argument graph + node status
├── format.ts       # AST → canonical FAN text
├── builder.ts      # builder edits: insert premise/defeater, replace chunk text, split, relabel
├── tokens.ts       # styled ranges (keyphrases, labels, terms, comments) for any editor host
├── render.ts       # tokens → lines of segments for a reading view
├── summary.ts      # one-line validation summary
├── fixes.ts        # quick fixes as text edits ("wrap in < >")
├── atomic.ts       # FAN-atomic counting; the host decides which text it applies to
└── index.ts
```

### 3.1 Lexer (Rules 1–3, 7)

- A **chunk** is one line in a code block. A trailing `\` joins the next line into the same chunk
  (Rule 2). Leading whitespace is insignificant, except to preserve it when formatting.
- **Keyphrases** are recognised only at the start of a chunk, case-insensitively, by longest match:
  `believing`, `with`, `unless`, `end`, `is justified by applying`, `is required by applying`,
  `to these premises`, `is justified by these premises`, `is required by these premises`. Any text
  after a keyphrase on the same chunk is ignored (Rule 3), which is why `with these bindings` works.
- **Labels**: a trailing `{…}` on a non-keyphrase chunk (Rule 7). Allow any non-empty content
  without `}`. The TM's examples include spaces, commas and hyphens.
- **`end`**: a convenience keyphrase that closes the current block (decided). Any following text on
  the chunk is ignored, as for every keyphrase. The formatter never adds it, but it keeps it where the
  author wrote it.
- **Comments**: `%` to end of line, anywhere in a chunk (decided), as long as the `%` starts the
  line or follows whitespace. That keeps percentages such as `>40%` in the chunk text. The TM uses
  comments in its examples (31 and 37) but no numbered rule defines them. The AST records comments,
  because the plugin's `% addresses {D2}` convention depends on them.
- **Bound terms**: `<term>` or `/term/` spans inside a chunk (Rule 5), case-folded for matching.

### 3.2 AST

```ts
type Strength = "justified" | "required"; // Rule C.b: non-deductive / deductive

interface Chunk {
  text: string;
  label?: string;
  ref?: string;
  terms: string[];
  span: Span;
}
// ref is set when the whole chunk is just "{label}" (a reference, as in Example 42)

interface Argument {
  conclusion: Chunk;
  reasoning:
    | { kind: "explicit"; strength: Strength; text: Chunk }
    | { kind: "implicit"; strength: Strength };
  premises: Chunk[];
  bindings: Binding[];
  defeaters: Chunk[];
  comments: Comment[]; // includes plugin annotations such as "addresses {D2}"
  span: Span;
}

interface Binding {
  term: string;
  value: string;
  kind?: "definition" | "name" | "reference";
  span: Span;
}

interface FanDocument {
  leadingBindings: Binding[];
  arguments: Argument[];
  diagnostics: Diagnostic[];
}
```

Spans let the editor map diagnostics and builder inserts back to exact text positions.

The implementation (`packages/fan-core/src/ast.ts`) extends this sketch so that invalid text
parses without loss. `FanDocument` also keeps every block and comment in source order; each
`Argument` keeps its own `blocks`; `Chunk.source` holds the chunk as written; and `conclusion`,
`reasoning` and the explicit reasoning `text` are optional because invalid text can lack them.

### 3.3 Validator

Each rule gets a stable diagnostic code so editor and sidebar messages stay consistent:

| Code         | Rule             | Check                                                                                                                                                                                                                                                            |
| ------------ | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `FAN-4a`     | Conclusion block | `believing` followed by exactly one chunk                                                                                                                                                                                                                        |
| `FAN-4b`     | Reasoning block  | explicit: one chunk, then a premise block; implicit: one or more chunks                                                                                                                                                                                          |
| `FAN-4c`     | Premise block    | non-empty                                                                                                                                                                                                                                                        |
| `FAN-4d`     | Binding block    | each chunk has `text : text`                                                                                                                                                                                                                                     |
| `FAN-4e`     | Defeater block   | non-empty                                                                                                                                                                                                                                                        |
| `FAN-5`      | Rule 5           | a bound term appears unmarked elsewhere, or a marked term is never bound (warnings)                                                                                                                                                                              |
| `FAN-6`      | Rule 6           | block order: conclusion, reasoning, then bindings and defeaters in either order                                                                                                                                                                                  |
| `FAN-7`      | Rule 7           | label on a keyphrase chunk, or an empty `{}`                                                                                                                                                                                                                     |
| `FAN-E`      | Rule E           | the same term bound to different values in one document; the plugin also checks it live across the whole compound argument                                                                                                                                       |
| `FAN-ref`    | (plugin)         | a `{label}` reference to a label that doesn't exist; duplicate labels; a finding label whose finding doesn't exist                                                                                                                                               |
| `FAN-link`   | (plugin)         | a child's `believing {P1}` disagrees with its `supports`; a root argument's conclusion differs from its claim's title (hint, with a "sync conclusion to claim title" fix); an argument has both `claim` and `parent` (error), or neither (warning: _unattached_) |
| `FAN-atomic` | (fan-core)       | an argument note holds more than one argument (warning, with a "split into child note" fix)                                                                                                                                                                      |

A finding label (prefix `f-`) used more than once is not a duplicate: it cites the same finding each
time ([ADR-0002](adr/0002-findings-separate-from-evidence-links.md)). `fan-core` treats a label as a
finding label through a predicate the caller supplies, defaulting to the `f-` prefix.

M2 ships the `fan-core` codes and `FAN-atomic`. `FAN-link` and the unknown-finding part of
`FAN-ref` need the ResearchIndex, so they arrive in M5, computed by `research-core`
(`ResearchIndex.checkArgument`). `FAN-link` adds two warnings the table doesn't list: a
`supports` or `addresses` label the parent lacks, and a child with neither. A finding label whose
text differs from the finding's current text gets a `FAN-ref` hint with an update fix (§4.4). `fan-core` counts the arguments for
`FAN-atomic` (`checkAtomic`); the plugin decides it applies to argument notes. Its "split into child
note" fix arrives with the builder in M5.

Known limits of M2, by design:

- Each `fan` block of a note is parsed on its own, so a `{label}` in one block does not resolve
  against a label in another block of the same note. Argument notes hold one block, so this only
  affects other notes.
- The reading view gets one block at a time from Obsidian, so its footer reports `FAN-atomic` only
  within that block. The editor and the FAN panel check the whole note.

Rules A–D are not validated. `graph.ts` exposes them as **review items** per argument, which the
review sidebar turns into a checklist (mockup 3). For a counter-argument, the checklist also asks
whether the conclusion negates or neutralises the defeater it addresses. Optional heuristics (for example a premise with no
verb, like "the test results report") can be shown as hints, never as errors.

### 3.4 Graph and status

`graph.ts` resolves labels across all arguments in a document, and across notes when the plugin
supplies a resolver. It produces a tree per top-level conclusion:

- **Premise status**: `developed` if a sub-argument concludes `{label}` or the premise carries a
  finding label (§4.4); otherwise `bare`.
- **Defeater status**: `addressed` if a child argument has `addresses: <label>`, or carries
  `% addresses {label}`; otherwise `open`.
- The plugin supplies the child arguments to `graph.ts` from other notes (§4.2). `fan-core` itself
  only ever sees FAN text.
- **Argument summary**: counts of bare premises and open defeaters, and the reasoning strength.

### 3.5 Tests

Encode every example and exercise in the TM as fixtures (`valid/*.fan`, `invalid/*.fan` with
expected diagnostic codes, and `semantic/*.fan` for text the TM rejects only under Rules A–D), plus round-trip tests: `format(parse(x))` keeps every chunk, label and
comment. These fixtures are the spec. Where the TM is ambiguous (for example what `end` means), the
fixture records the interpretation chosen.

## 4. Data model in the vault

### 4.1 Note types

Notes are identified by a `type` property. Folder locations are configurable defaults, not
requirements. Every link is stored on one side only, and the other direction is found by reverse
lookup.

| `type`              | Default location                    | Key properties                                                                                                                                  |
| ------------------- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `research-question` | `Research Questions/<topic>/`       | `status` (its claims are derived from the claims' `questions`)                                                                                  |
| `claim`             | `<topic>/Claims/`                   | `questions` (list of links), `assessment`; title written as a proposition                                                                       |
| `argument`          | `<topic>/Arguments/`                | root: `claim`; child: `parent` plus `supports` or `addresses`; `fan-verdict`; body has exactly one ` ```fan ` block holding one atomic argument |
| `source`            | `Literature Notes/` (citekey names) | `citekey`, `source-type`, `authors`, `year`, `doi`, `quality`, `findings`, `evidence`; evaluations also have `method`, `result`, `confidence`   |

- **Claims are always separate notes**, so that evidence links and root arguments can link to them,
  and one claim can serve several questions.
- **Assessment** (`unassessed | accepted | doubted | rejected`) is the user's own judgement of a claim.
  It is always set by hand. The dashboard shows it next to the evidence balance.
- **An evaluation is a source** with `source-type: evaluation`: the user's own experiment,
  replication or measurement. Its findings work exactly like a published source's.
- **`fan-verdict`** (`unreviewed | needs-work | sound-form`) records the review against Rules A–D.
  It judges the argument's form, not whether its conclusion is true.
- **Root or child**: an argument with `claim` is a root argument, and one with `parent` is a child.
  Both is a `FAN-link` error. Neither makes it _unattached_: a warning, and the tracker panel lists
  it so it isn't lost.
- **`citekey`** defaults to the note's filename when the source is created. Finding ids are built
  from it (§4.3).
- **Templates**: each note type has a built-in template (a frontmatter skeleton plus a few headings).
  A setting can point any type at a template file in the vault instead. Placeholders are plain
  (`{{title}}`, `{{date}}`, `{{claim}}`), with no Templater dependency.

### 4.2 One argument per note (decided)

Each argument note holds a single **atomic** argument: one conclusion with its reasoning,
premises, bindings and defeaters ([ADR-0001](adr/0001-one-argument-per-note.md)). A compound
argument is a tree of notes:

```yaml
# Arguments/C1 – sparse attention unsuitable.md   (root argument)
type: argument
claim: "[[Sparse attention is unsuitable beyond 32k tokens]]"
fan-verdict: unreviewed
```

```yaml
# Arguments/P1 – recall degrades.md   (child argument)
type: argument
parent: "[[C1 – sparse attention unsuitable]]" # the argument this one supports
supports: P1 # the parent's premise label it develops
# or, for a counter-argument:  addresses: D2
fan-verdict: unreviewed
```

- A **root argument** concludes a claim. A claim can have several root arguments, for and against.
  Its research question comes from the claim, so arguments have no `question` property.
- The child's FAN block still starts `believing {P1}`, so the text alone stays meaningful. The
  `parent` and `supports` (or `addresses`) properties are the machine-readable link. The validator
  flags disagreement between the two (`FAN-link`). It also shows a hint when a root argument's
  conclusion differs from its claim's title, offering to sync it, but never syncs on its own.
- **Children are derived, not stored.** The index finds them by reverse lookup on `parent`, so
  there is a single source of truth and Obsidian's link updating handles renames.
- **A counter-argument** (`addresses: D2`) concludes, in the author's own words, that the defeater
  does not hold. The builder never generates a negation.
- **Builder commands** create the child note ("Develop premise P2", "Counter defeater D1"), fill in
  its frontmatter and a FAN skeleton, and open it.
- **A second argument in the same note** gets a `FAN-atomic` warning with a "split into child note" fix.
- **Export** works on one root argument at a time. It walks the tree depth-first and joins the
  notes into one FAN document, with the bindings merged at the top. The root keeps its labels. Each
  child's labels are prefixed with the label of the parent premise or defeater it hangs off, nesting
  down the tree: P1 in the child that develops P2 becomes `{P2.P1}`. Labels inside
  `% addresses {…}` comments are rewritten too. Finding labels are left unchanged. If a rewritten
  label clashes with an existing one, export stops and names both labels
  ([ADR-0003](adr/0003-export-qualifies-labels.md)).
- **Rule E** is checked live across the whole tree in the FAN panel, using the same parent-chain
  resolution as labels. Export warns if a conflict remains.
- `% addresses {D2}` remains valid inside the FAN text, but with one argument per note the
  `addresses` property is the primary signal. The comment is written for readers of exported text.

### 4.3 Findings and evidence links

A **finding** is what a source reports. An **evidence link** ties one finding to one claim. They
are stored separately, so one finding can bear on several claims without its text being copied
([ADR-0002](adr/0002-findings-separate-from-evidence-links.md)). Both live in the source note's
frontmatter. The Properties UI can't edit lists of objects, so the Link-evidence modal (mockup 5) is
the editor. It writes through `app.fileManager.processFrontMatter`.

```yaml
findings:
  - id: f-lee2025-k3x9 # generated by the modal; never reused or rewritten
    text: "Lee & Park (2025) observe a >40% recall drop beyond 32k tokens"
    locator: "p. 7, Table 3"
evidence:
  - finding: f-lee2025-k3x9
    claim: "[[Sparse attention preserves long-range recall]]"
    stance: contradicts # supports | contradicts | qualifies | related
    weight: moderate # weak | moderate | strong (configurable)
    note: "Steepest for multi-hop questions"
```

- **Finding ids** have the form `f-<citekey>-<suffix>`, where the suffix is 4 random base-36
  characters, checked against the index for collisions. A random suffix needs no stored counter, so
  an id can't come back even if the source note is deleted and recreated. Ids are never rewritten,
  even when the citekey changes.
- **Weight** is the evidence link's field. "Strength" is reserved for FAN reasoning
  (justified or required).
- Findings are added by typing or pasting them into the modal. The plugin doesn't import PDF or
  reader annotations (§8).
- The modal also has an **edit mode**, opened from the evidence matrix (§5.2) on one link. It
  shows the finding and the claim read-only and changes only the stance, weight and note; to move a
  link, remove it and add a new one. "Remove link" asks for confirmation and deletes that one
  `evidence` entry, leaving the finding in place. Both edits are `research-core` operations on the
  properties object (`updateEvidenceLink`, `removeEvidenceLink`).

### 4.4 Linking FAN premises to findings

When the builder inserts a finding into an argument, it adds the finding's id as a FAN label:

```
is justified by these premises
   Lee & Park (2025) observe a >40% recall drop beyond 32k tokens {f-lee2025-k3x9}
```

This stays valid FAN (Rule 7), survives export, and gives the plugin an exact link back to the
source. The premise cites the finding, not an evidence link, because it states what the source
reports rather than how that bears on a claim. Finding labels mean the same thing everywhere in the
vault, so the same label can appear in several arguments.

- If the source's finding text changes, the argument shows a "finding text has changed" hint
  offering to update it.
- If the finding or its source note is deleted, the argument shows a `FAN-ref` "unknown finding"
  diagnostic.

### 4.5 Host-neutral model (`research-core`)

§4.1–4.4 describe the model as Obsidian stores it: YAML frontmatter, folders and wikilinks. The
model itself does not depend on that storage. `research-core` holds the parts any host can reuse
([ADR-0005](adr/0005-host-neutral-research-core.md)). Like `fan-core`, it is pure TypeScript with
no host imports; its only dependency is `fan-core`.

```
research-core/src/
├── types.ts          # Question, Claim, Source, Finding, EvidenceLink, Argument, Problem
├── parseNote.ts      # a note's properties (plain object) → typed model; collects problems
├── findingId.ts      # f-<citekey>-<suffix>, collision-checked against a set of known ids
├── evidenceEdit.ts   # add a finding; add, update or remove an evidence link, on a plain properties object
├── ResearchIndex.ts  # questions ↔ claims ↔ evidence ↔ arguments, over a host-supplied source
├── arguments.ts      # cross-note argument trees, inherited scope, FAN-link and finding checks
├── analysis.ts       # evidence balance and research directions
├── views.ts          # dashboard and tracker display models
├── argumentViews.ts  # argument tree, review checklist and findings builder display models
├── exportArgument.ts # join a compound argument into one FAN document (ADR-0003)
├── drafts.ts         # new argument notes: name, properties and FAN body
├── templates.ts      # placeholder filling ({{title}}, {{date}}, {{claim}})
└── index.ts
```

The seams between `research-core` and a host:

- **Properties in, properties out.** The core reads and edits a note's properties as a plain
  object. The host decides where they live: YAML frontmatter in Obsidian, block properties or a
  database in another app. Writing them back (`processFrontMatter` in Obsidian) is the host's job.
- **Notes are identified by an opaque id** the host supplies (a file path in Obsidian, a page
  name or uuid elsewhere). The core never parses it.
- **Links are resolved by the host.** The core receives link values as written (`[[Title]]`) and
  asks a host-supplied resolver which note they point to. To write a link, it asks a host-supplied
  link maker. Neither app's link syntax is hard-wired.
- **Argument text comes from the host.** With a note's properties, the host passes the text of
  its first `fan` block, which the core keeps for argument notes only. The host decides how it
  finds that block in its own storage.
- **Edits are offsets into FAN text.** Diagnostics, quick fixes and builder inserts that the
  cores return are measured within the FAN text they were given, never within a host's note. The
  host maps them into its editor.
- **Titles come from the host.** The core shows and compares a note's title as `title(id)`, which
  the host supplies; it never derives a title from a file name.
- **New notes are drafts.** For a new argument note the core returns a draft: a name, the
  properties as a plain object (links written by the host's link maker) and the FAN body. The
  host writes it in its own format.
- **Change events come from the host.** `ResearchIndex` exposes `upsert(note)`, `remove(id)` and
  `rename(from, to)`; the host wires its own events to them and supplies the timer used for
  debouncing.
- **Host-only features stay in the host:** `.base` files, folder settings, modals, views and
  commands. Template text is a host concern too, because it encodes the host's property syntax;
  only the placeholder filling is shared.

Not designed yet: how a host whose properties cannot hold nested lists of objects (for example
Logseq's `key:: value` properties) stores findings and evidence links. That host will need its
own encoding, such as child blocks, mapped to the same plain objects. It gets its own decision
when a port is planned.

## 5. The Obsidian plugin

````
obsidian-research/src/
├── main.ts                     # ResearchPlugin: onload/onunload, registers everything below
├── settings.ts                 # settings tab + defaults (folders, templates, weight scale)
├── model/
│   ├── metadataSource.ts       # metadataCache → research-core: properties, ids, link resolver
│   ├── writeNote.ts            # create notes from templates (template-file setting, folders)
│   ├── templates.ts            # built-in frontmatter templates
│   ├── folders.ts              # folder patterns with {{topic}}
│   └── text.ts                 # link targets, finding text from a line, note-name checks
├── index/
│   ├── researchIndex.ts        # wires metadataCache/vault events to research-core's ResearchIndex
├── bases.ts                    # .base files for the note types and the evidence matrix
├── fan/
│   ├── fences.ts               # find ```fan blocks in a note (CommonMark fences)
│   ├── noteDiagnostics.ts      # validate a note's blocks; diagnostics in note offsets
│   ├── codeBlock.ts            # registerMarkdownCodeBlockProcessor('fan'): reading view
│   ├── editorExtension.ts      # CodeMirror 6: highlighting + lint for ```fan in the editor
│   └── noteResearch.ts         # what the index adds to checking an argument note
├── argumentCommands.ts         # builder commands: new/child arguments, insert, split, export
├── views/
│   ├── DashboardView.ts        # mockup 1 (ItemView, tab)
│   ├── ArgumentTreeView.ts     # mockup 3 (ItemView, tab)
│   ├── EvidenceMatrixView.ts   # mockup 4 (ItemView, tab)
│   ├── BasesMatrixView.ts      # the matrix grid as a read-only Bases view (ADR-0006)
│   └── sidebar/
│       ├── TrackerPanel.ts     # questions + recently linked (right sidebar)
│       ├── FanPanel.ts         # validation + findings builder for the active note (+ .svelte)
│       └── ReviewPanel.ts      # checklist + verdict for the active argument (+ Review.svelte)
├── modals/
│   ├── LinkEvidenceModal.ts    # mockup 5 (Modal + Setting rows)
│   ├── ClaimSuggest.ts         # AbstractInputSuggest over claims, for the modal's claim field
│   ├── PickModal.ts            # fuzzy picker: a claim, a premise or a defeater
│   └── NamePromptModal.ts      # name (and topic) prompt for the New … commands
├── ui/                         # shared Svelte components (bars, chips, tree nodes)
├── commands.ts
└── statusBar.ts
````

### 5.1 Lifecycle and indexing

- `onload`: load settings; register views, the code-block processor, the editor extension, commands,
  the ribbon icon and the status-bar item. Defer indexing to `workspace.onLayoutReady` so startup
  stays fast.
- **ResearchIndex** (in `research-core`, §4.5) builds once from `metadataCache` (frontmatter only,
  no file reads). The plugin's `index/researchIndex.ts` feeds it `metadataCache.on('changed')` and
  vault `rename` and `delete`, and the index debounces them by roughly 300 ms. It emits typed events
  (`index-updated`, and `question-updated:<id>` for each question whose view changed) that views
  subscribe to.
- **Argument text lives in the ResearchIndex** (decided 2026-11-30, replacing a separate
  plugin-side FanIndex). The host passes each argument note's first `fan` block with its
  properties: from `metadataCache.on('changed')`, which carries the note's text, and at load and
  rename from `vault.cachedRead` of argument notes only. `research-core` parses it with `fan-core`
  and builds trees, research directions, export and the vault checks from it, behind the same
  events, so another host reuses all of it. The editor and the FAN panel still check the active
  note's live text, with the scope and checks the index supplies.
- Cross-note label resolution follows the `parent` chain. A child's `{P1}` resolves against its
  parent's labels, so labels only need to be unique within one note. There's no global namespace to
  collide in, except for finding labels, which resolve against the vault-wide finding ids in
  `ResearchIndex`.

### 5.2 Views

Each view is an `ItemView` with a registered view type. It renders a Svelte component that
subscribes to the index, and it stores its target (question path or argument path) in view state,
so tabs survive a restart.

| View            | Opens from                                | Shows                                                                                  |
| --------------- | ----------------------------------------- | -------------------------------------------------------------------------------------- |
| Dashboard       | command, ribbon, question note header     | claim balance next to each claim's assessment, argument summaries, research directions |
| Argument tree   | argument note action, dashboard link      | compound tree with premise/defeater status                                             |
| Evidence matrix | dashboard, command                        | sources × claims, a detail pane for the selected cell, and one claim's timeline        |
| Tracker panel   | right sidebar                             | questions list, recently linked findings, unattached arguments                         |
| FAN panel       | right sidebar, follows the active note    | diagnostics with quick fixes, findings builder                                         |
| Review panel    | right sidebar, when an argument is active | Rules A–D checklist, form verdict (written to `fan-verdict`)                           |

The evidence matrix is also a read-only **Bases view**
([ADR-0006](adr/0006-matrix-also-as-a-bases-view.md),
[how it behaves](evidence-matrix-bases-view.md)). The Base supplies the source rows, and
`research-core`'s `basesMatrixModel` decides the question, rows, order, groups and messages.

The **evidence balance** of a claim is two figures, side by side: supporting weight and
contradicting weight. Each evidence link counts as its weight's position in the configured scale
(weak = 1, moderate = 2, strong = 3 by default). `qualifies` and `related` links are shown as counts
but stay out of the balance.

**Research directions** are computed in one place (`ResearchIndex.directions(question)`) from:

- open defeaters and bare premises;
- **thin evidence**: claims with fewer than N distinct sources (evaluations included) that have a
  non-`related` evidence link; N defaults to 3;
- **stale evidence**: claims whose newest linked source is older than the recency window (by the
  source's `year`; default 3 years);
- **evaluation disagreements**: an evaluation and at least one published source link to the same
  claim with opposite stances (`supports` vs `contradicts`; `qualifies` never counts);
- **unaddressed contradictions**: a finding with a `contradicts` link to a claim whose root
  arguments never mention its finding label as a defeater, or in a child that addresses one. The
  action is "add as defeater"; the plugin never edits the argument on its own;
- **assessment mismatches**: an `accepted` claim whose contradicting weight exceeds its supporting
  weight, or a `rejected` claim whose supporting weight exceeds its contradicting weight. `doubted`
  and `unassessed` are never flagged.

Each has a "promote to claim/question" action that creates a note from a template. Thin and stale
claims promote to a question. Open defeaters and bare premises promote to a claim: the chunk's
text, without term marks, under the same topic and questions (not when the chunk only refers to a
label). Unaddressed contradictions, evaluation disagreements and assessment mismatches have no
promote action.

### 5.3 FAN in the editor

- **Reading view**: the code-block processor renders the AST (keyphrases styled, bound terms
  underlined, labels as chips, finding labels linked to their sources) and adds a footer with the
  validation summary.
- **Live Preview / source mode**: a CodeMirror 6 extension applies highlighting decorations inside
  ` ```fan ` fences and feeds diagnostics to `@codemirror/lint`. Quick fixes include
  "wrap term in `< >`" (Rule 5) and "create sub-argument for {P2}". The second comes with a
  `FAN-link` hint on each labelled bare premise of an argument note and opens the same prompt as
  "Develop premise…".
- **Builder**: commands insert a premise or a defeater through the `Editor` API, so undo history
  stays normal. They work in any note with a `fan` block, not only argument notes. They append to the right block (the premise block, or `unless`, created at the
  end of the argument when missing) with the next free `P<n>` or `D<n>` label, rather than at the
  cursor, so the result is always valid FAN. The FAN panel's findings builder inserts a finding
  the same way, labelled with its id. A counter-argument is always a child note ("Counter
  defeater", `% addresses {D1}` plus a `believing` skeleton whose conclusion the author writes),
  never a second argument in the same note (ADR-0001).

### 5.4 UI technology

- **Views and sidebars**: Svelte 5. It's small, compiles away, and is common in Obsidian plugins.
  Components take index snapshots as props and never touch the vault directly. Derived figures
  shown in views (evidence balance, research directions, argument summaries) are computed in
  `research-core` or `fan-core`, so another host shows the same numbers.
- **Modals and settings**: Obsidian's native `Modal`, `Setting` and `AbstractInputSuggest`
  (the claim search field), so they look exactly like core dialogs (mockup 5).
- **Styling**: `styles.css` uses Obsidian variables (`--background-secondary`,
  `--interactive-accent`, `--text-muted` and so on). Stance colours are plugin variables
  (`--fan-supports`, `--fan-contradicts`) with blue and orange defaults, chosen to stay
  distinguishable for colour-blind users, and can be overridden in CSS snippets.

### 5.5 Commands (initial set)

`New research question` · `New claim` · `New source` · `New argument from claim…` ·
`Link evidence…` · `Create Bases files` ·
`Open research dashboard` · `Open research tracker` · `Open FAN panel` · `Open FAN review panel` ·
`Open argument tree` · `Open evidence matrix` · `Develop premise…` · `Counter defeater…` ·
`FAN: insert premise / defeater` · `FAN: split extra argument into child note` ·
`FAN: format block` · `FAN: export argument as plain text` (copies to the clipboard)

## 6. Milestones

Each milestone is a shippable increment with a clear finish line.

| #   | Milestone                     | Done when                                                                                                                                               |
| --- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M0  | Scaffold                      | monorepo, esbuild, Vitest, lint, CI; empty plugin loads in `test-vault`                                                                                 |
| M1  | `fan-core` parser + validator | all TM fixtures pass; round-trip formatting is lossless                                                                                                 |
| M2  | FAN in the editor             | reading-view renderer, CM6 highlighting + lint, FAN panel with `fan-core` diagnostics and `FAN-atomic`                                                  |
| M3  | Notes + evidence              | `research-core` package; note types, built-in templates, findings + Link-evidence modal, ResearchIndex, `.base` files for questions, claims and sources |
| M4  | Dashboard + tracker           | mockup 1 working against `test-vault`                                                                                                                   |
| M5  | Arguments                     | builder, finding labels, `FAN-link` and unknown-finding diagnostics, graph status, export, argument tree + review panel (mockups 2–3)                   |
| M6  | Matrix + timeline             | mockup 4: evidence matrix view with cell detail and timeline, `Open evidence matrix` command, dashboard button, Link-evidence modal edit mode           |
| M7  | Polish                        | DOI/arXiv metadata import, export of question briefs, settings, docs, first release                                                                     |

M0–M6 are done; M7 is next.

M1 has no Obsidian dependency and can start right away. M2 and M3 can then proceed in parallel.
After M6, a read-only Bases view of the evidence matrix was added alongside the native one
([ADR-0006](adr/0006-matrix-also-as-a-bases-view.md)); it needs Obsidian 1.10.2.

## 7. Testing strategy

- **fan-core**: Vitest unit tests driven by the TM fixtures; property-style round-trip tests.
- **research-core**: `ResearchIndex`, the directions logic and the evidence edits run against an
  in-memory fake of the host's metadata source and link resolver. A test checks that no file in
  `research-core` or `fan-core` imports `obsidian` (or any other host API).
- **Plugin logic**: keep Obsidian-specific glue thin. Plugin modules that don't import `obsidian`
  are unit-tested; the rest is checked by hand in `test-vault/`.
- **Manual QA**: `test-vault/` holds the sample data shown in the mockups. A `dev` script copies
  the build output into `test-vault/.obsidian/plugins/` after each rebuild, and the Hot Reload
  community plugin reloads it. It copies rather than symlinks because on macOS file events fire on
  a symlink's target, so Hot Reload would not see the rebuild.

## 8. Decisions and open questions

Decided (2026-11-29):

- **One atomic argument per note**, linked to its parent through `parent` and `supports`/`addresses`
  (§4.2).
- **`end`** is a convenience keyphrase that closes a block (§3.1).
- **`%`** starts a comment that runs to the end of the line (§3.1).
- **Claims are always separate notes.** A claim lists its questions; a question's claims are
  derived (§4.1).
- **Findings are separate from evidence links**, and finding labels are global
  ([ADR-0002](adr/0002-findings-separate-from-evidence-links.md), §4.3–4.4).
- **Export renames note-local labels by their position in the tree**
  ([ADR-0003](adr/0003-export-qualifies-labels.md)).
- **An evaluation is a kind of source**, not a separate note type (§4.1).
- **Bases**: the plugin ships `.base` files for the flat note types. The evidence matrix stays a
  native view, and a read-only Bases view is offered alongside it
  ([ADR-0006](adr/0006-matrix-also-as-a-bases-view.md)).
- **Desktop only for v1** (`isDesktopOnly: true`). Papers are read on a tablet, but notes and
  arguments are processed on the laptop.

Decided (2026-11-30):

- **The research model lives in a host-neutral `research-core` package**, beside `fan-core`, so
  a later port to another app (for example Logseq) reuses it
  ([ADR-0005](adr/0005-host-neutral-research-core.md), §4.5). How such a host stores findings and
  evidence links is left until a port is planned.
- **Argument text goes into the ResearchIndex**, which depends on `fan-core`, instead of a
  plugin-side FanIndex (§5.1). New argument notes are host-neutral drafts, and core edits are
  offsets into FAN text (§4.5).
- **The builder appends to the right block**, not at the cursor, and a counter-argument is always
  a child note (§5.3).
- **Export copies the joined argument to the clipboard** (§5.5).
- **Argument notes get a folder setting** (`{{topic}}/Arguments/` by default). A root argument
  goes in its claim's topic; a child goes next to its parent.

Non-goals:

- **Importing annotations.** Findings are typed or pasted into the Link-evidence modal on purpose:
  restating a finding is part of understanding it.

No open questions remain. The vocabulary is defined in [`CONTEXT.md`](../CONTEXT.md).
