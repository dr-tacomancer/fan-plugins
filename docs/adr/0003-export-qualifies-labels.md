# Export qualifies note-local labels by tree path

Labels other than finding labels only need to be unique within their own note, because a child's
`{P1}` resolves through its `parent` chain. When export joins a compound argument into one FAN
document, it rewrites these labels to their path in the tree (for example `{C1.P2.P1}`) so that
siblings that both use `{P1}` don't collide. Finding labels are left unchanged (see ADR-0002). We
chose this over requiring labels that are unique across the vault, which would make authors pick
long or arbitrary labels in every note.
