# The vault stays readable without the plugin, not fully queryable

Plain text is still the source of truth, but we only guarantee that **flat** properties (on questions,
claims, sources and arguments) can be queried with Bases or Dataview when the plugin isn't
installed. Findings and evidence links are nested lists in source frontmatter. Bases can't usefully
query them, so they are read and written through the plugin. The plugin ships `.base` files for the
flat note types, and the evidence matrix is a native view. We rejected making each evidence link its
own note: that would make evidence fully queryable, at the cost of many tiny notes and of the
finding/evidence-link structure in ADR-0002. A custom Bases view for the matrix may be revisited
after M6.
