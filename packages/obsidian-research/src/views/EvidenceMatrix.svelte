<!--
  The evidence matrix's content (mockup 4): sources as rows, the question's claims as columns,
  and one stance chip per distinct stance in each cell. Plain data in, actions out;
  EvidenceMatrixView.ts owns the vault.
-->
<script lang="ts">
  import { STANCES } from "research-core";
  import type { MatrixChip, MatrixModel, NoteId, Stance, ViewAction } from "research-core";

  /** The component's props. */
  interface Props {
    /** Called when a link asks for an action. */
    onAction: (action: ViewAction) => void;
  }

  let { onAction }: Props = $props();
  let model = $state<MatrixModel | null>(null);
  /** True until the research index has loaded the vault. */
  let loading = $state(true);

  /** Replace what the matrix shows; null says the question no longer exists. */
  export function setModel(next: MatrixModel | null): void {
    model = next;
    loading = false;
  }

  /** Show the loading state until the index has loaded the vault. */
  export function setLoading(): void {
    model = null;
    loading = true;
  }

  /** The letter a chip shows for its stance, so stances never rely on colour alone. */
  const LETTER: Record<Stance, string> = {
    supports: "S",
    contradicts: "C",
    qualifies: "Q",
    related: "R",
  };

  /** A chip's text: the letter, with "×n" when it stands for several evidence links. */
  function chipText(chip: MatrixChip): string {
    return chip.count > 1 ? `${LETTER[chip.stance]}×${chip.count}` : LETTER[chip.stance];
  }

  /** A chip's hover text, e.g. "supports, weight 2 of 3" or "supports ×2". */
  function chipTitle(chip: MatrixChip, scaleSize: number): string {
    return chip.weight === undefined
      ? `${chip.stance} ×${chip.count}`
      : `${chip.stance}, weight ${chip.weight} of ${scaleSize}`;
  }

  /** Open a note by id. */
  function open(note: NoteId): void {
    onAction({ kind: "open-note", note });
  }
</script>

{#if model}
  <div class="fan-matrix">
    <header class="fan-matrix-header">
      <h2 class="fan-dash-title">
        <button class="fan-matrix-link" onclick={() => open(model!.question.id)}>
          {model.question.title}
        </button>
      </h2>
      <span class="fan-dash-legend">
        {#each STANCES as stance (stance)}
          <span class="fan-matrix-chip fan-matrix-{stance}">{LETTER[stance]}</span>{stance}
        {/each}
      </span>
    </header>

    {#if model.columns.length === 0}
      <p class="fan-dash-empty">No claims serve this question yet.</p>
    {:else}
      <div class="fan-matrix-scroll">
        <table class="fan-matrix-grid">
          <thead>
            <tr>
              <th class="fan-matrix-source">Source</th>
              {#each model.columns as column (column.id)}
                <th class="fan-matrix-claim">
                  <button
                    class="fan-matrix-link fan-matrix-claim-title"
                    title={column.title}
                    onclick={() => open(column.id)}
                  >
                    {column.title}
                  </button>
                  <div
                    class="fan-dash-detail"
                    aria-label={`Supporting ${column.supporting}, contradicting ${column.contradicting}`}
                  >
                    <span class="fan-matrix-supports-text">{column.supporting}</span>
                    |
                    <span class="fan-matrix-contradicts-text">{column.contradicting}</span>
                  </div>
                </th>
              {/each}
            </tr>
          </thead>
          <tbody>
            {#each model.rows as row (row.id)}
              <tr class:fan-matrix-evaluation={row.evaluation}>
                <th class="fan-matrix-source" scope="row">
                  <button class="fan-matrix-link" onclick={() => open(row.id)}>
                    {row.citekey}
                  </button>
                  <div class="fan-dash-detail">{row.quality}</div>
                </th>
                {#each row.cells as cell (cell.claim)}
                  <td class="fan-matrix-cell">
                    {#each cell.chips as chip (chip.stance)}
                      <span
                        class="fan-matrix-chip fan-matrix-{chip.stance}"
                        title={chipTitle(chip, model.scaleSize)}
                      >
                        {chipText(chip)}
                        {#if chip.weight !== undefined}
                          <span class="fan-matrix-pips" aria-hidden="true">
                            {#each { length: chip.weight }, i (i)}
                              <span class="fan-matrix-pip"></span>
                            {/each}
                          </span>
                        {/if}
                      </span>
                    {/each}
                  </td>
                {/each}
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      {#if model.rows.length === 0}
        <p class="fan-dash-empty">No source has an evidence link to these claims yet.</p>
      {/if}
    {/if}
  </div>
{:else if loading}
  <p class="fan-dash-empty">Loading research notes…</p>
{:else}
  <p class="fan-dash-empty">
    This research question no longer exists. Open another with "Open evidence matrix".
  </p>
{/if}
