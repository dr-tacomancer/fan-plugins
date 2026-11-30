<!--
  The review panel's content (mockup 3, "Review"): the semantic-rule checklist for the active
  argument and its form verdict. Ticks are kept only while the panel shows the same note; the
  verdict is saved to the note's `fan-verdict` property by ReviewPanel.ts.
-->
<script lang="ts">
  import { FORM_VERDICTS, type FormVerdict, type ReviewModel } from "research-core";

  /** The component's props. */
  interface Props {
    /** Called when a verdict button is clicked. */
    onVerdict: (verdict: FormVerdict) => void;
  }

  let { onVerdict }: Props = $props();
  let model = $state<ReviewModel | null>(null);
  /** Ticked checklist rows, by rule; reset when the panel shows another note. */
  let ticked = $state<Record<string, boolean>>({});

  /** Replace what the panel shows. */
  export function setModel(next: ReviewModel | null): void {
    if (next?.note !== model?.note) ticked = {};
    model = next;
  }

  /** Button text for each verdict. */
  const VERDICT_LABELS: Record<FormVerdict, string> = {
    unreviewed: "Not reviewed",
    "needs-work": "Needs work",
    "sound-form": "Sound form",
  };
</script>

<div class="fan-panel">
  {#if model}
    <div class="fan-panel-title">Review · {model.title}</div>
    <div class="fan-panel-heading">Semantic checklist</div>
    {#each model.items as item (item.rule)}
      <label class="fan-review-item">
        <input type="checkbox" bind:checked={ticked[item.rule]} />
        <span>
          <span class="fan-panel-where">
            Rule {item.rule === "counter" ? "counter-argument" : item.rule}
          </span>
          <span class="fan-panel-message">{item.question}</span>
          {#each item.chunks as chunk, i (i)}
            <span class="fan-review-chunk">{chunk}</span>
          {/each}
        </span>
      </label>
    {/each}
    <div class="fan-panel-heading">Form verdict</div>
    <div class="fan-panel-where">
      Judges the argument's form against Rules A–D, not whether it is true.
    </div>
    <div class="fan-review-verdicts">
      {#each FORM_VERDICTS as verdict (verdict)}
        <button class:mod-cta={model.verdict === verdict} onclick={() => onVerdict(verdict)}>
          {VERDICT_LABELS[verdict]}
        </button>
      {/each}
    </div>
    <div class="fan-panel-where">Saved to the note's fan-verdict property.</div>
  {:else}
    <div class="fan-panel-empty">Open an argument note to review it.</div>
  {/if}
</div>
