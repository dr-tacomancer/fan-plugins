# Findings are separate from evidence links, and finding labels are global

A source note lists its **findings** (`id`, text, locator) separately from its **evidence links**
(`finding`, `claim`, stance, weight, note), so one finding can bear on several claims without its
text being copied. FAN premises cite the finding, not the evidence link, using the finding id as a
label (`{f-<citekey>-<suffix>}`, with a random 4-character suffix). Unlike other FAN labels, finding labels mean the same thing everywhere
in the vault. Ids are opaque: the random suffix means no counter has to be stored, so an id can't come back after a deletion, and ids are never rewritten, even when a citekey changes.
