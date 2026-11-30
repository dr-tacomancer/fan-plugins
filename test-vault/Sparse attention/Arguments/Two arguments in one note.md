---
type: argument
fan-verdict: unreviewed
---

An argument note holding two arguments. The second `believing` gets a `FAN-atomic` warning,
because each argument note holds one argument (ADR-0001).

```fan
believing
    Recall degrades with sparse attention beyond 32k tokens {P1}
is justified by these premises
    Lee & Park (2025) observe a >40% recall drop beyond 32k tokens {f-lee2025-k3x9}

% addresses {D2}
believing
    The recall drop also appears on real retrieval workloads
is justified by these premises
    Ortiz et al. (2026) report the drop on three production RAG logs
```
