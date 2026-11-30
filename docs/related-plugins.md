# Related Obsidian plugins

Status: survey · 2026-11-30 · compares [`implementation-plan.md`](implementation-plan.md) with
community plugins found in the Obsidian plugin listings. The plugins were not installed or tested;
details come from their listing pages and forum posts.

No existing plugin combines what this plugin plans to do. Several cover parts of it, and one,
Discourse Graphs, comes close to the research-tracking half. No plugin supports FAN itself, so
the `fan-core` parser and validator have no equivalent.

## The closest plugins

| Plugin                                                                                                                                                                                                                                                                                                 | What it does                                                                                                                                                                                                   | Overlap with our plan                                                                                          | What it lacks                                                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Discourse Graphs](https://community.obsidian.md/plugins/discourse-graphs)                                                                                                                                                                                                                             | Question, Claim, Evidence and Source notes with supports / opposes / informs / derivedFrom relations. Has a tldraw canvas and a sidebar showing each note's links. Needs the Datacore plugin. Works on mobile. | Very high for M3–M4: nearly the same note types as our questions, claims and sources, with links between them. | No argument structure, no weights or evidence balance, no research directions, no claim assessments. A "Finding" is the Evidence note itself, not a separate id like ours (ADR-0002).      |
| [Argument Map with Argdown](https://community.obsidian.md/plugins/obsidian-argdown-plugin)                                                                                                                                                                                                             | Argdown code blocks drawn as argument maps in reading view. Desktop only.                                                                                                                                      | Same approach as our ` ```fan ` blocks in M2: a text notation in a code block, rendered in reading view.       | Uses a different notation. No validation with diagnostic codes, no live highlighting or lint in the editor, no link to sources or findings, and arguments aren't split into one note each. |
| [Catego](https://community.obsidian.md/plugins/catego)                                                                                                                                                                                                                                                 | A canvas for argument maps with typed boxes and lines, logic operators and notes as nodes. Saves its own `.catego` files.                                                                                      | Similar goal to our argument tree view.                                                                        | Drawn on a canvas instead of written as text, and its files aren't Markdown, which goes against "plain text is the source of truth". Very few users (about 40 downloads).                  |
| [StandardForm](https://community.obsidian.md/plugins/standardform)                                                                                                                                                                                                                                     | Turns standard-form logic arguments in code blocks into styled output.                                                                                                                                         | Rendering a notation in reading view.                                                                          | Only displays arguments: no validation and no research model.                                                                                                                              |
| Zotero plugins ([Zotero Integration](https://community.obsidian.md/plugins/obsidian-zotero-desktop-connector), [ZotLit](https://community.obsidian.md/plugins/zotlit), [ZotFlow](https://community.obsidian.md/plugins/zotflow), [Scholar Buddy](https://community.obsidian.md/plugins/scholar-buddy)) | Import citations and annotations into literature notes keyed by citekey.                                                                                                                                       | They create the `source` notes we expect.                                                                      | Nothing beyond the literature note.                                                                                                                                                        |

## Where our plan differs

1. **A FAN validator.** Mechanical checks of Rules 1–7 and E with stable diagnostic codes, plus a
   Rules A–D review checklist. No plugin validates any argument notation; Argdown and StandardForm
   only draw it.
2. **Arguments tied to evidence.** Finding labels inside FAN text resolve to source notes, and the
   plan flags contradictions that no argument addresses. Discourse Graphs links evidence but has no
   arguments; the argument plugins have arguments but no evidence.
3. **Numbers, not just links.** The evidence balance and the computed research directions (thin
   evidence, stale evidence, disagreements between evaluations and published sources, assessment
   mismatches) go further than Discourse Graphs' context panel.
4. **Fewer dependencies.** Discourse Graphs needs Datacore. Our plan needs no other plugin and keeps
   simple properties queryable through Bases (ADR-0004).

## Things worth deciding

- **Positioning against Discourse Graphs.** A user who only wants question → claim → evidence
  tracking may find Discourse Graphs good enough. Our stronger pitch is FAN arguments plus evidence
  analysis, so the README should say that.
- **Working alongside the Zotero plugins.** Our `source` notes use citekey filenames, which matches
  what Zotero Integration produces. If M7's metadata import read those existing notes, users could
  keep their current Zotero workflow instead of starting over.
- **Mobile.** Discourse Graphs runs on mobile, and our v1 is desktop only. That's fine for now, but
  it's a visible gap.

## Sources

- [Discourse Graphs listing](https://community.obsidian.md/plugins/discourse-graphs) and
  [forum post](https://forum.obsidian.md/t/discourse-graphs-plugin-for-knowledge-management/116432)
- [Argument Map with Argdown](https://community.obsidian.md/plugins/obsidian-argdown-plugin)
- [Catego listing](https://community.obsidian.md/plugins/catego) and
  [stats](https://www.obsidianstats.com/plugins/catego)
- [StandardForm](https://community.obsidian.md/plugins/standardform)
- [Argument-mapping tag on obsidianstats](https://www.obsidianstats.com/tags/argument-mapping)
- [Forum thread on question-claim-evidence in Obsidian](https://forum.obsidian.md/t/questions-claim-evidence-discourse-graph-in-obsidian/48685)
- [Zotero Integration](https://community.obsidian.md/plugins/obsidian-zotero-desktop-connector),
  [ZotLit](https://community.obsidian.md/plugins/zotlit),
  [ZotFlow](https://community.obsidian.md/plugins/zotflow),
  [Scholar Buddy](https://community.obsidian.md/plugins/scholar-buddy)
