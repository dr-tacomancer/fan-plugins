---
type: source
citekey: eval-compute-2021
source-type: evaluation
method: profiled block-sparse kernels on our cluster at 64k tokens
result: 52% of dense FLOPs
confidence: high
year: 2021
findings:
  - id: f-eval-compute-2021-k4s7
    text: Our profiling measures block-sparse attention at 52% of dense FLOPs at 64k tokens
    locator: run 2021-06-03
evidence:
  - finding: f-eval-compute-2021-k4s7
    claim: "[[Sparse attention halves compute at 64k tokens]]"
    stance: supports
    weight: moderate
---

# Evaluation: compute at 64k

Our own profiling, so its timeline dot is dashed. (Invented sample data.)
