# UI mockups

These are design mockups of the research-tracker and FAN-argument plugin, drawn inside an Obsidian window. They are design references only: no plugin code lives here.

The live, viewable canvas is at <https://claude.ai/artifact/U1RsLoTPsy2dMFSuWEgseG> (private until shared). The files in this folder are its sources, kept under version control.

| File                     | View                                                                              |
| ------------------------ | --------------------------------------------------------------------------------- |
| `Main.dc.html`           | 1 · Question dashboard (plugin view tab + "Research tracker" sidebar)             |
| `ArgumentEditor.dc.html` | 2 · FAN argument note: source / reading-view toggle, validation + builder sidebar |
| `ArgumentTree.dc.html`   | 3 · Compound argument tree + review checklist and verdict                         |
| `EvidenceMatrix.dc.html` | 4 · Sources × claims matrix and timeline, selected-cell sidebar                   |
| `EvidenceModal.dc.html`  | 5 · "Link evidence" modal over a literature note                                  |
| `LeftPane.dc.html`       | Shared Obsidian chrome (ribbon + file explorer), imported by every view           |
| `canvas.json`            | Canvas index: artboard positions, titles and pages                                |

## Opening them

The `.dc.html` files are Design Component pages. They need the design canvas's runtime (`support.js`), so they won't render if you open them directly in a browser. To view or edit them, use the canvas link above. To pick up edits made there, read the artifact's files again and copy them over these.

All data shown (the sparse-attention question, sources, findings) is invented sample data.
