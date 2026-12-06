<!--
  The evidence matrix's content (mockup 4): sources as rows, the question's claims as columns,
  and one stance chip per distinct stance in each cell. Selecting a cell shows its evidence links,
  their findings and the arguments citing them in the detail pane, each with Edit and Remove
  buttons. On a focused cell, arrow keys select and focus the neighbouring cell and Enter opens
  its source note. Below the grid, a timeline places one claim's evidence links at their sources'
  years; clicking a dot selects its cell, and clicking a column's balance figures shows that
  column's timeline. Plain data in, actions and selections out; EvidenceMatrixView.ts owns the
  vault, the selection and the timeline's claim.

  BasesMatrixView.ts draws the same grid read-only: no detail pane, timeline or arrow keys, with
  the Base's groups as headed runs of rows and a count of the sources shown.
-->
<script lang="ts">
  import {
    LOADING_MESSAGE,
    matrixNeighbour,
    NO_CLAIMS_MESSAGE,
    NO_EVIDENCE_MESSAGE,
    STANCES,
  } from "research-core";
  import type { MatrixChip, MatrixDirection, NoteId, Stance, ViewAction } from "research-core";
  import { tick } from "svelte";
  import type { EvidenceMatrixModel } from "./EvidenceMatrixView";

  /** The component's props. */
  interface Props {
    /** Called when a link asks for an action. */
    onAction: (action: ViewAction) => void;
    /** Called when the user selects a cell; optional so the shared view props type fits. */
    onSelect?: (source: NoteId, claim: NoteId) => void;
    /** Called when the user picks a column's timeline; optional for the same reason. */
    onTimelineClaim?: (claim: NoteId) => void;
    /**
     * Draws the grid alone, without the detail pane, timeline, pressed states or arrow keys;
     * `onSelect` and `onTimelineClaim` then only report clicks.
     */
    readOnly?: boolean;
  }

  let { onAction, onSelect, onTimelineClaim, readOnly = false }: Props = $props();
  let shown = $state<EvidenceMatrixModel | null>(null);
  let model = $derived(shown?.matrix ?? null);
  let detail = $derived(shown?.detail ?? null);
  let timeline = $derived(shown?.timeline ?? null);
  let sections = $derived.by(() => {
    if (!shown) return [];
    return shown.sections ? shown.sections : [{ rows: shown.matrix.rows }];
  });
  let emptyMessage = $derived(
    shown?.emptyMessage ??
      (sections.every((section) => section.rows.length === 0) ? NO_EVIDENCE_MESSAGE : undefined),
  );
  /** The timeline's section, to scroll to it. */
  let timelineSection = $state<HTMLElement | null>(null);
  /** True until the research index has loaded the vault. */
  let loading = $state(true);
  /** The grid's table, to find the cell button an arrow key moves focus to. */
  let grid = $state<HTMLTableElement | null>(null);

  /** Replace what the matrix shows; null says the question no longer exists. */
  export function setModel(next: EvidenceMatrixModel | null): void {
    shown = next;
    loading = false;
  }

  /** Show the loading state until the index has loaded the vault. */
  export function setLoading(): void {
    shown = null;
    loading = true;
  }

  /** Scroll the timeline into view once the current model is drawn. */
  export async function showTimeline(): Promise<void> {
    await tick();
    timelineSection?.scrollIntoView({ block: "nearest" });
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

  /** Whether a cell is the selected one. */
  function isSelected(source: NoteId, claim: NoteId): boolean {
    return detail?.source.id === source && detail.claim.id === claim;
  }

  /** The direction each arrow key moves the selection. */
  const ARROWS: Partial<Record<string, MatrixDirection>> = {
    ArrowUp: "up",
    ArrowDown: "down",
    ArrowLeft: "left",
    ArrowRight: "right",
  };

  /**
   * Keyboard handling on a cell button: an arrow selects and focuses the neighbouring cell
   * (staying put at an edge); Enter opens the source note. Space keeps the button's own
   * behaviour, selecting the cell. A read-only grid handles only Enter.
   */
  function onCellKeydown(event: KeyboardEvent, source: NoteId, claim: NoteId): void {
    // Leave modified keys to Obsidian and screen readers (e.g. VoiceOver's Ctrl+Opt+arrows).
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === "Enter") {
      // Stop the button's own Enter click, which would select instead of open.
      event.preventDefault();
      open(source);
      return;
    }
    const direction = readOnly ? undefined : ARROWS[event.key];
    // Only the tab's matrix holds its rows, and only the tab handles arrow keys.
    if (!direction || !shown || shown.sections) return;
    event.preventDefault();
    const next = matrixNeighbour(shown.matrix, { source, claim }, direction);
    if (!next) return;
    onSelect?.(next.source, next.claim);
    const buttons = grid?.querySelectorAll<HTMLButtonElement>(".fan-matrix-cell-button") ?? [];
    for (const button of buttons) {
      if (button.dataset.source === next.source && button.dataset.claim === next.claim) {
        button.focus();
        break;
      }
    }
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

    {#if shown?.countLine}
      <p class="fan-dash-detail">{shown.countLine}</p>
    {/if}

    {#if model.columns.length === 0}
      <p class="fan-dash-empty">{NO_CLAIMS_MESSAGE}</p>
    {:else}
      <div class="fan-matrix-scroll">
        <table class="fan-matrix-grid" bind:this={grid}>
          <thead>
            <tr>
              <th class="fan-matrix-source">Source</th>
              {#each model.columns as column (column.id)}
                <th class="fan-matrix-claim" class:is-timeline={timeline?.claim.id === column.id}>
                  <button
                    class="fan-matrix-link fan-matrix-claim-title"
                    title={column.title}
                    onclick={() => open(column.id)}
                  >
                    {column.title}
                  </button>
                  <button
                    class="fan-matrix-link fan-dash-detail fan-matrix-balance"
                    title="Show this claim's timeline"
                    aria-label={`Supporting ${column.supporting}, contradicting ${column.contradicting}. Show timeline`}
                    aria-pressed={readOnly ? undefined : timeline?.claim.id === column.id}
                    onclick={() => onTimelineClaim?.(column.id)}
                  >
                    <span class="fan-matrix-supports-text">{column.supporting}</span>
                    |
                    <span class="fan-matrix-contradicts-text">{column.contradicting}</span>
                  </button>
                </th>
              {/each}
            </tr>
          </thead>
          {#each sections as section, s (s)}
            <tbody>
              {#if section.heading}
                <tr class="fan-matrix-group">
                  <th colspan={model.columns.length + 1} scope="rowgroup">
                    <span>{section.heading}</span>
                  </th>
                </tr>
              {/if}
              {#each section.rows as row (row.id)}
                <tr class:fan-matrix-evaluation={row.evaluation}>
                  <th class="fan-matrix-source" scope="row">
                    <button class="fan-matrix-link" onclick={() => open(row.id)}>
                      {row.citekey}
                    </button>
                    <div class="fan-dash-detail">{row.quality}</div>
                  </th>
                  {#each row.cells as cell (cell.claim)}
                    <td class="fan-matrix-cell" class:is-selected={isSelected(row.id, cell.claim)}>
                      <button
                        class="fan-matrix-cell-button"
                        aria-pressed={readOnly ? undefined : isSelected(row.id, cell.claim)}
                        aria-label={cell.label}
                        data-source={row.id}
                        data-claim={cell.claim}
                        onclick={() => onSelect?.(row.id, cell.claim)}
                        onkeydown={(event) => onCellKeydown(event, row.id, cell.claim)}
                      >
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
                      </button>
                    </td>
                  {/each}
                </tr>
              {/each}
            </tbody>
          {/each}
        </table>
      </div>
      {#if emptyMessage}
        <p class="fan-dash-empty">{emptyMessage}</p>
      {/if}

      {#if timeline}
        <section
          class="fan-matrix-timeline"
          aria-labelledby="fan-matrix-timeline-title"
          bind:this={timelineSection}
        >
          <header class="fan-matrix-timeline-header">
            <h3 id="fan-matrix-timeline-title" class="fan-matrix-detail-title">
              Timeline · {timeline.claim.title}
            </h3>
            <span class="fan-dash-detail">{timeline.caption.text}</span>
          </header>
          {#if timeline.years.length > 0}
            <div class="fan-matrix-timeline-axis">
              {#each timeline.years as year (year.year)}
                <div class="fan-matrix-timeline-year">
                  <div class="fan-matrix-timeline-dots">
                    {#each year.dots as dot, i (i)}
                      <button
                        class="fan-matrix-dot fan-matrix-{dot.stance}"
                        class:is-evaluation={dot.evaluation}
                        title={dot.label}
                        aria-label={`${year.year}, ${dot.stance}${dot.evaluation ? ", evaluation" : ""}: ${dot.label}`}
                        onclick={() => onSelect?.(dot.cell.source, dot.cell.claim)}
                      ></button>
                    {/each}
                  </div>
                  <span class="fan-matrix-timeline-label">{year.year}</span>
                </div>
              {/each}
            </div>
          {/if}
          {#if timeline.undatedNote}
            <p class="fan-dash-detail">{timeline.undatedNote}</p>
          {/if}
        </section>
      {/if}

      {#if !readOnly}
        <section class="fan-matrix-detail" aria-label="Selected cell">
          {#if detail}
            <h3 class="fan-matrix-detail-title">
              {detail.source.citekey} × {detail.claim.title}
            </h3>
            {#if detail.evidenceLinks.length === 0}
              <p class="fan-dash-empty">This source has no evidence link to this claim.</p>
            {/if}
            {#each detail.evidenceLinks as link, i (i)}
              <div class="fan-matrix-detail-link">
                <div class="fan-matrix-detail-meta">
                  <span class="fan-matrix-chip fan-matrix-{link.stance}">
                    {LETTER[link.stance]}
                  </span>
                  <span class="fan-matrix-{link.stance}-text">{link.stance}</span>
                  <span>{link.weight}</span>
                  {#if link.finding.locator}
                    <span class="fan-dash-detail">{link.finding.locator}</span>
                  {/if}
                </div>
                <div class="fan-matrix-detail-label">Finding</div>
                <p class="fan-matrix-detail-text">{link.finding.text}</p>
                {#if link.note}
                  <div class="fan-matrix-detail-label">Note</div>
                  <p class="fan-matrix-detail-text">{link.note}</p>
                {/if}
                <div class="fan-matrix-detail-label">Used in arguments</div>
                {#if link.citingArguments.length === 0}
                  <p class="fan-dash-detail">No argument cites this finding yet.</p>
                {:else}
                  <ul class="fan-matrix-detail-arguments">
                    {#each link.citingArguments as citing, j (j)}
                      <li>
                        {citing.prefix}
                        <button class="fan-matrix-link" onclick={() => open(citing.argument)}>
                          {citing.title}
                        </button>
                      </li>
                    {/each}
                  </ul>
                {/if}
                <div class="fan-matrix-detail-actions">
                  {#each link.actions as button (button.label)}
                    <button onclick={() => onAction(button.action)}>{button.label}</button>
                  {/each}
                </div>
              </div>
            {/each}
            <div class="fan-matrix-detail-actions">
              {#each detail.actions as button (button.label)}
                <button onclick={() => onAction(button.action)}>{button.label}</button>
              {/each}
            </div>
          {:else}
            <p class="fan-dash-empty">Select a cell</p>
          {/if}
        </section>
      {/if}
    {/if}
  </div>
{:else if loading}
  <p class="fan-dash-empty">{LOADING_MESSAGE}</p>
{:else}
  <p class="fan-dash-empty">
    This research question no longer exists. Open another with "Open evidence matrix".
  </p>
{/if}
