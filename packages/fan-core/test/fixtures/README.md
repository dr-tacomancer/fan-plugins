# FAN 2023 fixtures

Every example and exercise in Holloway's _The Friendly Argument Notation (FAN): 2023 Version_
(NASA/TM-20230004423) that contains FAN text, as test input for `fixtures.test.ts`. These fixtures
are the spec for `fan-core`'s parser and validator.

## Folders

- `valid/`: text the TM presents as valid. It must parse with no errors. Warnings are allowed:
  the TM's own valid Examples 30 and 31 use bound terms unmarked, which `FAN-5` warns about.
- `semantic/`: text the TM rejects only under its semantic Rules A–D. These rules are review-checklist
  items, not diagnostics, so the syntax must be error-free.
- `invalid/`: text that breaks a syntax rule. It must produce at least one diagnostic.

## Header lines

Each file starts with `%` comments, which are valid FAN:

- `% source:` the TM example or exercise. Note that the TM numbers two examples "23".
- `% expect:` the exact set of diagnostic codes the file must produce, or `none`.
- `% context:` present when a block-level example (such as a lone premise block) is completed into
  a whole argument so that it can be validated as a document. Only the named block comes from the TM.
- `% note:` / `% rule:` why the file gets the codes it does. The TM doesn't publish answers for
  its exercises, so the notes record the interpretation chosen.

## Transcription

The TM is typeset, so a chunk often wraps across lines. Here each chunk is one line, or uses a
trailing `\` (Rule 2). Words hyphenated only by line wrapping are rejoined, and ligatures are
written as plain letters. Spelling (including the TM's typos, such as "United State") and quotation
marks are kept.

Examples that are lists of separate chunks rather than FAN text (Examples 5–8, 38 and 39) are
tested as tables in `lexer.test.ts`.
