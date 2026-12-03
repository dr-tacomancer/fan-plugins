# Research tracker + FAN arguments

An Obsidian plugin for tracking research questions, tying what sources report to the claims they
bear on, and building arguments for those claims in Holloway's Friendly Argument Notation (FAN 2023).

## Language

### Research

**Research question**:
An open question that organises a body of research; claims are investigated in its service.
_Avoid_: Topic, project

**Claim**:
A proposition, written as a sentence that can be true or false, that the user is investigating. Always
its own note, so that evidence and arguments can link to it.
_Avoid_: Hypothesis, assertion, thesis

**Assessment**:
The user's own judgement of a claim: unassessed, accepted, doubted, or rejected. Always set by
hand, never computed from the evidence.
_Avoid_: Status, belief, conclusion

**Source**:
Anything that reports findings: a published work (paper, preprint, dataset, report) or an evaluation.
_Avoid_: Reference, citation, paper

**Evaluation**:
A source that is the user's own empirical result (an experiment, replication or measurement) rather
than a published work.
_Avoid_: Assessment, appraisal (a source's quality is its **quality**, not an evaluation)

**Finding**:
A single proposition that a source or evaluation reports, with a locator showing where. It exists
independently of any claim.
_Avoid_: Result, observation, evidence

**Evidence link**:
The relation between one finding and one claim, with a stance and a weight. One finding can have
evidence links to several claims.
_Avoid_: Evidence (on its own), citation, link

**Stance**:
How an evidence link bears on its claim: supports, contradicts, qualifies, or related.
_Avoid_: Polarity, direction

**Weight**:
How much an evidence link counts toward its claim: weak, moderate, or strong.
_Avoid_: Strength (reserved for FAN reasoning)

**Evidence balance**:
A claim's total supporting weight next to its total contradicting weight. It is never merged into
one score.
_Avoid_: Score, net evidence

**Evidence matrix**:
A grid of one research question's sources against its claims, showing how each source's findings
bear on each claim. Only sources with an evidence link to one of those claims belong in it.
_Avoid_: Evidence table, heatmap

### Arguments (FAN)

**Argument**:
One atomic FAN argument: a conclusion, its reasoning, its premises, and optionally bindings and
defeaters. Each argument is its own note.
_Avoid_: Proof, case

**Root argument**:
An argument whose conclusion is a claim. A claim can have several root arguments, for and against.

**Unattached argument**:
An argument that is neither a root argument nor a child of another argument.

**Compound argument**:
A tree of arguments in which each child develops a premise of its parent or counters one of its
defeaters.
_Avoid_: Argument map, chain

**Strength**:
Whether an argument's reasoning is deductive (**required**) or non-deductive (**justified**).
_Avoid_: Weight, confidence

**Premise**:
A chunk in an argument's premise block. It is **developed** when a child argument concludes it or
when it cites a finding; otherwise it is **bare**.

**Defeater**:
A chunk in an argument's `unless` block: a condition that would defeat the argument. It is
**addressed** when a child argument counters it; otherwise it is **open**.
_Avoid_: Objection, rebuttal, counterexample

**Finding label**:
A FAN label holding a finding's id (prefix `f-`), which ties a premise to the finding it states.
Unlike other labels, it means the same thing everywhere in the vault.

**Form verdict**:
The result of reviewing an argument against FAN's semantic rules (A–D): unreviewed, needs-work, or
sound-form. It judges the argument's form, not whether its conclusion is true.
_Avoid_: Verdict (on its own), score, rating
