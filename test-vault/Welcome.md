# Test vault

Sample vault for manual QA of the FAN Research plugin. The sparse-attention data is invented, as
in `design/mockups/`.

Research notes (M3): one research question in `Research Questions/Sparse attention/`, three
claims in `Sparse attention/Claims/`, and three sources in `Literature Notes/` (`eval-recall-64k`
is an evaluation). To try them:

- Open a source and run "FAN Research: Link evidence…" with the cursor on a line of its summary.
- Open the research question and run "New claim": the claim lists the question.
- Run "Create Bases files for questions, claims and sources" and open the files in `Research/`.

`Sparse attention/` holds FAN samples for M2: an argument note with one Rule 5 warning (and its
"Wrap in < >" fix), an argument note holding two arguments (`FAN-atomic`), and a note whose FAN
breaks several syntax rules. Open the FAN panel with the command "FAN Research: Open FAN panel".

## Running the plugin here

1. From the repository root, run `npm run dev`. It rebuilds on every change and copies
   `main.js`, `manifest.json` and `styles.css` into `.obsidian/plugins/fan-research/`.
2. Open this folder as a vault in Obsidian and turn off Restricted mode.
3. For reload on rebuild, install the community plugin "Hot Reload" (by pjeby) in this vault. The
   dev build writes the `.hotreload` marker it looks for. Without it, toggle the plugin off and on.
