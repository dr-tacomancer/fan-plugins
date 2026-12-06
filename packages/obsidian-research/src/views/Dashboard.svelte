<!--
  The research dashboard's content (mockup 1): question header, summary cards, claims with their
  evidence balance, and research directions. Plain data in, actions out; DashboardView.ts owns
  the vault.
-->
<script lang="ts">
  import {
    LOADING_MESSAGE,
    NO_CLAIMS_MESSAGE,
    type DashboardModel,
    type NoteId,
    type ViewAction,
  } from "research-core";

  /** The component's props. */
  interface Props {
    /** Called when a link or button asks for an action. */
    onAction: (action: ViewAction) => void;
  }

  let { onAction }: Props = $props();
  let model = $state<DashboardModel | null>(null);
  /** True until the research index has loaded the vault. */
  let loading = $state(true);

  /** Replace what the dashboard shows; null says the question no longer exists. */
  export function setModel(next: DashboardModel | null): void {
    model = next;
    loading = false;
  }

  /** Show the loading state until the index has loaded the vault. */
  export function setLoading(): void {
    model = null;
    loading = true;
  }

  /** The largest weight on either side, so balance bars share one scale. */
  let maxWeight = $derived(
    Math.max(1, ...(model?.claims ?? []).flatMap((c) => [c.supporting, c.contradicting])),
  );

  /** A bar's width as a percentage of half the balance column. */
  function width(value: number): string {
    return `${(value / maxWeight) * 100}%`;
  }

  /** Open a note by id. */
  function open(note: NoteId): void {
    onAction({ kind: "open-note", note });
  }
</script>

{#if model}
  <div class="fan-dash">
    <header class="fan-dash-header">
      <h2 class="fan-dash-title">
        <button class="fan-dash-link" onclick={() => open(model!.question.id)}>
          {model.question.title}
        </button>
        {#if model.question.status}
          <span class="fan-chip">{model.question.status}</span>
        {/if}
      </h2>
      <div class="fan-dash-stats">
        {model.stats}
        <button
          class="fan-dash-matrix"
          onclick={() => onAction({ kind: "open-evidence-matrix", question: model!.question.id })}
        >
          Matrix
        </button>
      </div>
    </header>

    <div class="fan-dash-cards">
      {#each model.cards as card (card.label)}
        <div class="fan-dash-card">
          <div class="fan-dash-cap">{card.label}</div>
          <div class="fan-dash-value">{card.value}</div>
          <div class="fan-dash-detail">{card.detail}</div>
        </div>
      {/each}
    </div>

    <section>
      <div class="fan-dash-section-head">
        <h3 class="fan-dash-cap">Claims</h3>
        <span class="fan-dash-legend">
          <span class="fan-swatch fan-swatch-supports"></span>supports
          <span class="fan-swatch fan-swatch-contradicts"></span>contradicts
        </span>
      </div>
      {#if model.claims.length === 0}
        <p class="fan-dash-empty">{NO_CLAIMS_MESSAGE}</p>
      {:else}
        <table class="fan-dash-claims">
          <thead>
            <tr>
              <th>Claim</th>
              <th>Balance</th>
              <th>Assessment</th>
              <th>Arguments</th>
            </tr>
          </thead>
          <tbody>
            {#each model.claims as claim (claim.id)}
              <tr>
                <td>
                  <button class="fan-dash-link" onclick={() => open(claim.id)}>
                    {claim.title}
                  </button>
                  <div class="fan-dash-detail">{claim.detail}</div>
                </td>
                <td>
                  <div
                    class="fan-balance"
                    aria-label={`Supporting ${claim.supporting}, contradicting ${claim.contradicting}`}
                  >
                    <div class="fan-balance-side fan-balance-left">
                      <div
                        class="fan-bar fan-bar-supports"
                        style:width={width(claim.supporting)}
                      ></div>
                    </div>
                    <div class="fan-balance-side">
                      <div
                        class="fan-bar fan-bar-contradicts"
                        style:width={width(claim.contradicting)}
                      ></div>
                    </div>
                  </div>
                  <div class="fan-dash-detail">{claim.supporting} · {claim.contradicting}</div>
                </td>
                <td>
                  <span class="fan-chip fan-assessment-{claim.assessment}">{claim.assessment}</span>
                </td>
                <td>
                  {#each claim.arguments as arg (arg.id)}
                    <div>
                      <button class="fan-dash-link" onclick={() => open(arg.id)}>
                        {arg.title}
                      </button>
                      <span class="fan-chip">{arg.verdict}</span>
                      <button
                        class="fan-tree-action"
                        onclick={() => onAction({ kind: "open-argument-tree", argument: arg.id })}
                      >
                        Tree
                      </button>
                      <div class="fan-dash-detail">{arg.detail}</div>
                    </div>
                  {/each}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      {/if}
    </section>

    <section>
      <h3 class="fan-dash-cap">Research directions</h3>
      {#if model.directions.length === 0}
        <p class="fan-dash-empty">Nothing to follow up.</p>
      {:else}
        <ul class="fan-dash-directions">
          {#each model.directions as direction, i (i)}
            <li>
              <span class="fan-chip">{direction.tag}</span>
              <span class="fan-dash-direction-text">{direction.text}</span>
              <span class="fan-dash-actions">
                {#each direction.actions as button (button.label)}
                  <button onclick={() => onAction(button.action)}>{button.label}</button>
                {/each}
              </span>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  </div>
{:else if loading}
  <p class="fan-dash-empty">{LOADING_MESSAGE}</p>
{:else}
  <p class="fan-dash-empty">
    This research question no longer exists. Open another with "Open research dashboard".
  </p>
{/if}
