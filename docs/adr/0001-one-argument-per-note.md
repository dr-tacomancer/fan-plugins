# One atomic argument per note

Each argument note holds exactly one FAN argument. A compound argument is a tree of notes linked by
`parent` plus `supports: <premise label>` or `addresses: <defeater label>`, and a parent's children are
found by reverse lookup rather than stored. We chose this over keeping a whole compound argument in
one note's FAN block so that each sub-argument can carry its own frontmatter (form verdict, links),
be linked to and reviewed on its own, and be renamed safely by Obsidian's link updating. The cost is
that a complete FAN document exists only when it is exported (see ADR-0003).
