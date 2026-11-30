---
type: argument
claim: "[[Sparse attention is unsuitable beyond 32k tokens]]"
fan-verdict: unreviewed
---

Root argument for the sparse-attention claim. Line 23 uses the bound term "sparse attention"
without marking it, so the editor and the FAN panel show a Rule 5 warning with a "Wrap in < >"
fix. The conclusion is worded differently from the claim's title, so they also show a hint with
a "Sync conclusion to claim title" fix.

P1 is developed by the child note "P1 – recall degrades" and D2 is addressed by "D2 – drop on
real workloads"; P2 is still bare and D1 still open, so the dashboard lists both as research
directions. Open the argument tree to see the whole compound argument.

```fan
with these bindings
    <long context> : inputs exceeding 32k tokens
    <sparse attention> : see [[Sparse attention]]
believing
    <Sparse attention> is unsuitable for <long context> retrieval tasks {C1}
is justified by these premises
    Recall degrades with sparse attention beyond 32k tokens {P1}
    Compute savings do not offset the accuracy loss for retrieval {P2}
unless
    Retrofitted <sparse attention> with retraining preserves recall {D1}
    The recall drop appears only on synthetic benchmarks {D2}
```
