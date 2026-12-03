# The evidence matrix in Bases

The evidence matrix is also a view type for Bases, so you can filter, sort and group a research
question's sources, and embed the grid in the question's note. It needs Obsidian 1.10.2 or later.
The view is read-only. Click a cell or a claim's balance figures to open the evidence matrix tab,
where you can read findings and edit evidence links.

## Set it up

1. Run `FAN Research: Create Bases files`. It writes `Evidence matrix.base` and leaves existing
   files alone.
2. Embed the file in a research question note:

   ```markdown
   ![[Evidence matrix.base]]
   ```

To show a question outside its note, pick it under **Configure view → Research question**.

## What the Base controls

- **Rows.** The Base's results decide which sources are shown. Only sources with an evidence link
  to one of the question's claims become rows. The line "3 of 8 sources shown" counts those.
- **Order.** With no sort, rows are ordered by year then citekey, with your evaluations last. A
  sort replaces that order completely.
- **Groups.** Grouping by a property such as `source-type` adds a heading per value. Sources
  without a value are under "None".

Claim columns and each claim's evidence balance come from every evidence link, so filtering never
changes them.

## Limits

- **Filters and sorts are shared.** They are saved in the `.base` file, so every note that embeds
  it changes together. For filters of its own, give a question a copy of the file, or write a
  `base` code block directly in its note. The block needs the `hostNote` line, which is how the
  view finds the note it is in:

  ````markdown
  ```base
  filters:
    and:
      - 'note.type == "source"'
      - note.year >= 2023
  views:
    - type: fan-research-bases-matrix
      name: Evidence matrix
      hostNote: this.file.path
  ```
  ````

- **`quality` sorts alphabetically** (high, low, medium), because it is free text.
- **Result limits count every note in the Base,** including sources with no evidence link to the
  question, so a limit can show fewer rows than you expect.
- **The Properties menu has no effect.** Rows always show the citekey and `quality`.
- **The toolbar's result count** counts every source note, not the rows shown.
