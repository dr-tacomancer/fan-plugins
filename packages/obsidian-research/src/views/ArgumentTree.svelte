<!--
  The argument tree's content (mockup 3): a compound argument as nested conclusions, premises and
  defeaters with their status, the findings they cite, and builder actions. Plain data in,
  actions out; ArgumentTreeView.ts owns the vault.
-->
<script lang="ts">
  import { LOADING_MESSAGE } from "research-core";
  import type { ArgumentTreeModel, NoteId, TreeArgument, ViewAction } from "research-core";

  /** The component's props. */
  interface Props {
    /** Called when a link or button asks for an action. */
    onAction: (action: ViewAction) => void;
    /** Called when the export button is clicked. */
    onExport: () => void;
  }

  let { onAction, onExport }: Props = $props();
  let model = $state<ArgumentTreeModel | null>(null);
  /** True until the research index has loaded the vault. */
  let loading = $state(true);

  /** Replace what the tree shows; null says the argument no longer exists or has no FAN. */
  export function setModel(next: ArgumentTreeModel | null): void {
    model = next;
    loading = false;
  }

  /** Show the loading state until the index has loaded the vault. */
  export function setLoading(): void {
    model = null;
    loading = true;
  }

  /** Open a note by id. */
  function open(note: NoteId): void {
    onAction({ kind: "open-note", note });
  }
</script>

{#snippet argumentNode(node: TreeArgument, role: string)}
  <div class="fan-tree-node">
    <div class="fan-tree-conclusion">
      <div class="fan-tree-cap">
        {#if node.label}<span class="fan-tree-label">{node.label}</span>{/if}
        {role}{node.reasoning ? ` · ${node.reasoning}` : ""}
        {#if node.verdict}<span class="fan-chip">{node.verdict}</span>{/if}
      </div>
      {#if node.note}
        <button class="fan-dash-link" onclick={() => open(node.note!)}>
          {node.conclusion || "(no conclusion yet)"}
        </button>
      {:else}
        <span>{node.conclusion}</span>
      {/if}
    </div>
    <ul class="fan-tree-list">
      {#each node.premises as premise, i (i)}
        <li class="fan-tree-item fan-tree-{premise.status}">
          <div class="fan-tree-cap">
            <span class="fan-tree-status">{premise.status === "developed" ? "✓" : "⚠"}</span>
            {#if premise.label && !premise.finding}<span class="fan-tree-label">
                {premise.label}
              </span>{/if}
            premise · {premise.status}
            {#each premise.actions as button (button.label)}
              <button class="fan-tree-action" onclick={() => onAction(button.action)}>
                {button.label}
              </button>
            {/each}
          </div>
          {#if premise.finding}
            <div class="fan-tree-finding">
              ◆ {premise.text} ·
              <button class="fan-dash-link" onclick={() => open(premise.finding!.source)}>
                {premise.finding.citekey}
              </button>
            </div>
          {:else}
            <div>{premise.text}</div>
          {/if}
          {#each premise.children as child, j (j)}
            {@render argumentNode(child, "sub-argument")}
          {/each}
        </li>
      {/each}
      {#each node.defeaters as defeater, i (i)}
        <li class="fan-tree-item fan-tree-defeater fan-tree-{defeater.status}">
          <div class="fan-tree-cap">
            <span class="fan-tree-status">{defeater.status === "addressed" ? "✓" : "⚠"}</span>
            {#if defeater.label}<span class="fan-tree-label">{defeater.label}</span>{/if}
            defeater · {defeater.status}
            {#each defeater.actions as button (button.label)}
              <button class="fan-tree-action" onclick={() => onAction(button.action)}>
                {button.label}
              </button>
            {/each}
          </div>
          <div>{defeater.text}</div>
          {#if defeater.finding}
            <div class="fan-tree-finding">
              ◆ from
              <button class="fan-dash-link" onclick={() => open(defeater.finding!.source)}>
                {defeater.finding.citekey}
              </button>
            </div>
          {/if}
          {#each defeater.counters as counter, j (j)}
            {@render argumentNode(counter, "counter-argument")}
          {/each}
        </li>
      {/each}
    </ul>
  </div>
{/snippet}

{#if model}
  <div class="fan-dash fan-tree">
    <header class="fan-dash-header">
      <h2 class="fan-dash-title">{model.title} · Argument tree</h2>
      <div class="fan-dash-legend">
        <span>✓ developed / addressed</span>
        <span>⚠ bare / open</span>
        <span>◆ finding</span>
        <button onclick={onExport}>Export as FAN</button>
      </div>
    </header>
    {@render argumentNode(model.node, "conclusion")}
  </div>
{:else if loading}
  <p class="fan-dash-empty">{LOADING_MESSAGE}</p>
{:else}
  <p class="fan-dash-empty">
    This argument no longer exists or has no FAN yet. Open another with "Open argument tree".
  </p>
{/if}
