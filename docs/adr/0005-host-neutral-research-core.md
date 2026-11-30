# The research model lives in a host-neutral package

The research model (note types, property parsing, finding ids, evidence edits, `ResearchIndex`,
template placeholders, and figures derived from them such as the evidence balance) lives in
`packages/research-core`, beside `fan-core`, with no Obsidian or other host imports. The Obsidian
plugin is the first host: it reads and writes YAML frontmatter, resolves wikilinks, wires
`metadataCache` events into the index, and owns `.base` files, folders, modals and views. Notes are
known to the core by an opaque id, and links are resolved and written through functions the host
supplies. We chose this so a later port, for example to Logseq, reuses the model and only writes
its storage, events and UI. We rejected keeping these modules inside the plugin package: they
would be Obsidian-free in practice, but nothing would keep them that way, and moving them after
M4 and M5 build on them would cost more than one extra package now. We did not abstract storage
further: how a host whose properties can't hold nested lists (Logseq's `key:: value`) stores
findings and evidence links is decided when a port is planned.
