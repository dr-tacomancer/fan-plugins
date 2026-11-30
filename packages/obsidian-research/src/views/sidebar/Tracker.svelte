<!--
  The research tracker panel's content (mockup 1, right sidebar): questions, recently linked
  findings and unattached arguments. Plain data in, callbacks out; TrackerPanel.ts owns the vault.
-->
<script lang="ts">
  import type { NoteId, TrackerModel, ViewAction } from "research-core";

  /** The component's props. */
  interface Props {
    /** Called with a question's id when its row is clicked. */
    onOpenQuestion: (id: NoteId) => void;
    /** Called when a row asks for an action. */
    onAction: (action: ViewAction) => void;
  }

  let { onOpenQuestion, onAction }: Props = $props();
  let model: TrackerModel = $state({ questions: [], recent: [], unattached: [] });

  /** Replace what the panel shows. */
  export function setModel(next: TrackerModel): void {
    model = next;
  }
</script>

<div class="fan-tracker">
  <h4 class="fan-dash-cap">Questions</h4>
  {#if model.questions.length === 0}
    <p class="fan-dash-empty">No research questions yet.</p>
  {/if}
  {#each model.questions as q (q.id)}
    <button class="fan-tracker-row" onclick={() => onOpenQuestion(q.id)}>
      <div class="fan-tracker-title">{q.title}</div>
      <div class="fan-dash-detail">{q.detail}</div>
    </button>
  {/each}

  <h4 class="fan-dash-cap">Recently linked</h4>
  {#if model.recent.length === 0}
    <p class="fan-dash-empty">No evidence linked yet.</p>
  {/if}
  {#each model.recent as r, i (i)}
    <button class="fan-tracker-row" onclick={() => onAction(r.open)}>
      <div class="fan-tracker-title">
        <span class="fan-stance-dot fan-stance-{r.stance}" title={r.stance}></span>{r.finding}
      </div>
      <div class="fan-dash-detail">{r.source} → {r.claim}</div>
    </button>
  {/each}

  {#if model.unattached.length > 0}
    <h4 class="fan-dash-cap">Unattached arguments</h4>
    {#each model.unattached as a (a.id)}
      <button class="fan-tracker-row" onclick={() => onAction({ kind: "open-note", note: a.id })}>
        <div class="fan-tracker-title">{a.title}</div>
        <div class="fan-dash-detail">no claim or parent</div>
      </button>
    {/each}
  {/if}
</div>
