# The evidence matrix also gets a read-only Bases view

This follows up [ADR-0004](0004-readable-not-fully-queryable.md). We will offer the matrix as a
custom Bases view **alongside** the native matrix view, not instead of it. The Base supplies the
source rows, already filtered and sorted. The research index still supplies the claim columns, the
cells and each claim's evidence balance, so evidence links stay nested properties. The Bases grid is
read-only, and clicking a cell opens the native view at that cell. This gives filtering, sorting and
embedding in a research question note without building them ourselves. We rejected replacing the
native view: cell detail, the timeline, keyboard navigation and editing evidence links were not
tried inside a Bases view.

## What the spike showed

A throwaway prototype ([#24](https://github.com/dr-tacomancer/fan-plugins/issues/24), branch
`spike/bases-matrix`, never merged) was checked by hand in `test-vault/` with Obsidian 1.15.1.
The question option overrode the embedding note, "n of m sources shown" followed the filters, and
the claims' evidence balances stayed at their totals while rows were filtered.

| Criterion                                                                     | Result | Why                                                                                                                                |
| ----------------------------------------------------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| Filtering and sorting by `year`, `quality` and `source-type` changes the rows | Pass   | Each worked from the Bases toolbar.                                                                                                |
| Embedded in a research question note, the view shows that question's claims   | Pass   | One Base file worked in two question notes, including while another note was active. It needs the formula described below.         |
| Adding, editing or removing an evidence link updates the open grid            | Pass   | The view re-renders when the research index changes. The links were edited in the file on disk, not with `Link evidence…`.         |
| The view reuses the matrix model and grid component                           | Pass   | It calls `matrixModel` and keeps the rows the Base returns. `EvidenceMatrix.svelte` only gained a prop that hides the detail pane. |

## What building it must handle

- **The Base's sort replaces the matrix's default order,** so evaluations are no longer listed
  last.
- **Obsidian 1.10.2, not 1.10.0.** Reading the embedding note (`getEvaluatedFormula`) and the file
  picker for the question option were both added in 1.10.2. The plugin's minimum version (1.9.0)
  rises to 1.10.2 when the grid is built.
- **The Base file must store `hostNote: this.file.path`** (a view option holding that formula). A
  default declared on the option is shown in the view's settings but not applied, so without the
  stored line an embedded view finds no question. A `.base` file the plugin ships must include it.
  Obsidian's type definitions say an embedded formula is evaluated against the active file; in
  1.15.1 it used the embedding note even while another note was active.
- **Filters and sorts are saved in the Base file,** so changing them in one question note changes
  every note that embeds the same file.
- **`quality` sorts alphabetically** (high, low, medium), not from low to high. `quality` is free text,
  so Bases cannot know the order.
- **The toolbar's result count is not the row count.** It counts every note in the Base, including
  sources with no evidence link to the question. The view's own "3 of 8 sources shown" is needed.
- **A filter that hides every row** must say so. The prototype reused the grid's message "No source
  has an evidence link to these claims yet", which is wrong then.
- **Cells do not open the native view yet,** and the balance figures do nothing when clicked.

## Open points

- **Grouping** is ignored: the prototype reads the ungrouped list, so no group headings appear and
  the order does not change. Showing groups would need a change to the grid component.
- **Result limits** apply to the Base's notes. From Obsidian's type definitions, and not tested: a
  source with no evidence link to the question would still use up part of the limit.
- **No research question** (the Base opened on its own with none picked): a one-line message was
  enough for the prototype.
- **The Base's own refresh** was not tested without the index listener.
