/**
 * Built-in note templates (`docs/implementation-plan.md` §4.1): a YAML frontmatter skeleton plus
 * a few headings for each research note type.
 *
 * @remarks
 * Placeholders are `{{title}}`, `{{date}}` and `{{claim}}`, filled by `research-core`'s
 * `fillPlaceholders`. Values that may need YAML quoting (a note's name as citekey, a question
 * link) are written after creation through `processFrontMatter` rather than through the
 * template, so they are always escaped correctly.
 */
import type { NoteKind } from "research-core";

/** The built-in template for each note type. */
export const BUILT_IN_TEMPLATES: Readonly<Record<NoteKind, string>> = {
  "research-question": `---
type: research-question
status: open
---
# {{title}}

## Why it matters

## Notes
`,
  claim: `---
type: claim
questions: []
assessment: unassessed
---
# {{title}}

## Notes
`,
  source: `---
type: source
source-type: paper
authors: []
year:
doi:
quality:
findings: []
evidence: []
---
# {{title}}

## Summary

## Notes
`,
  argument: `---
type: argument
claim: "{{claim}}"
fan-verdict: unreviewed
---
# {{title}}

\`\`\`fan
believing
    {{title}}
is justified by these premises

\`\`\`
`,
};
