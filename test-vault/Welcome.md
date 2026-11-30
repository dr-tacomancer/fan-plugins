# Test vault

Sample vault for manual QA of the FAN Research plugin. The sparse-attention sample data shown in
`design/mockups/` arrives with the milestones that use it (M3 onwards).

## Running the plugin here

1. From the repository root, run `npm run dev`. It rebuilds on every change and copies
   `main.js`, `manifest.json` and `styles.css` into `.obsidian/plugins/fan-research/`.
2. Open this folder as a vault in Obsidian and turn off Restricted mode.
3. For reload on rebuild, install the community plugin "Hot Reload" (by pjeby) in this vault. The
   dev build writes the `.hotreload` marker it looks for. Without it, toggle the plugin off and on.
