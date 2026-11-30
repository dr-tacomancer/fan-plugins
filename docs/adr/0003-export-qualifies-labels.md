# Export qualifies note-local labels by tree path

Labels other than finding labels only need to be unique within their own note, because a child's
`{P1}` resolves through its `parent` chain. When export joins a compound argument into one FAN
document (one per root argument), the root keeps its labels and each child's labels are prefixed
with the label of the parent premise or defeater it develops or counters, nesting down the tree (for
example `{P2.P1}`), so that siblings that both use `{P1}` don't collide. Labels inside
`% addresses {…}` comments are rewritten too, and export stops if a rewritten label still clashes. Finding labels are left unchanged (see ADR-0002). We
chose this over requiring labels that are unique across the vault, which would make authors pick
long or arbitrary labels in every note.
