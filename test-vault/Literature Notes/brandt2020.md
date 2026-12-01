---
type: source
citekey: brandt2020
source-type: paper
authors:
  - Brandt
year: 2020
quality: high
findings:
  - id: f-brandt2020-t5v1
    text: Local-window plus global-token attention retrieves facts from 12k-token documents as well as dense attention
    locator: §4.2
  - id: f-brandt2020-h7c3
    text: The same pattern uses 48% of dense attention's FLOPs at 64k tokens
    locator: Figure 3
evidence:
  - finding: f-brandt2020-t5v1
    claim: "[[Sparse attention preserves long-range recall]]"
    stance: supports
    weight: strong
  - finding: f-brandt2020-h7c3
    claim: "[[Sparse attention halves compute at 64k tokens]]"
    stance: supports
    weight: strong
---

# Window plus global tokens

Brandt, 2020. (Invented sample data.)
