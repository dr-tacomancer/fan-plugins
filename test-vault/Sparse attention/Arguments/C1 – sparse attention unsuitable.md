---
type: argument
claim: "[[Sparse attention is unsuitable beyond 32k tokens]]"
fan-verdict: unreviewed
---

Root argument for the sparse-attention claim. Line 18 uses the bound term "sparse attention"
without marking it, so the editor and the FAN panel show a Rule 5 warning with a "Wrap in < >"
fix.

```fan
with these bindings
    <long context> : inputs exceeding 32k tokens
    <sparse attention> : see [[Sparse attention]]
believing
    <Sparse attention> is unsuitable for <long context> retrieval tasks {C1}
is justified by these premises
    Recall degrades with sparse attention beyond 32k tokens {P1}
    Compute savings do not offset the accuracy loss for retrieval {P2}
    Lee & Park (2025) observe a >40% recall drop beyond 32k tokens {f-lee2025-k3x9}
unless
    Retrofitted <sparse attention> with retraining preserves recall {D1}
    The recall drop appears only on synthetic benchmarks {D2} % see the child argument
```
