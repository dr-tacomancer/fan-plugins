<!--
  The FAN panel's content (mockup 2): validation rows for the active note, and for an argument
  note the findings builder. Plain data in, callbacks out; the ItemView in FanPanel.ts owns the
  vault and the editor.
-->
<script lang="ts">
  import { setIcon } from "obsidian";
  import type { Severity } from "fan-core";
  import { NO_NOTE, type PanelModel } from "./panelModel";

  /** The component's props: callbacks into the ItemView that owns the editor. */
  interface Props {
    /** Called with a row's index when the row is clicked. */
    onSelect: (index: number) => void;
    /** Called with a row's index when its fix button is clicked. */
    onFix: (index: number) => void;
    /** Called when an extra argument's "Split into child note" button is clicked. */
    onSplit: () => void;
    /** Called with a finding's id when the builder inserts it as a premise or defeater. */
    onInsert: (kind: "premise" | "defeater", finding: string) => void;
  }

  let { onSelect, onFix, onSplit, onInsert }: Props = $props();
  let model: PanelModel = $state(NO_NOTE);

  /** Replace what the panel shows. */
  export function setModel(next: PanelModel): void {
    model = next;
  }

  /** The Lucide icon shown for each severity, as in Obsidian's own UI. */
  const ICONS: Record<Severity, string> = {
    error: "circle-x",
    warning: "triangle-alert",
    hint: "lightbulb",
  };

  /**
   * Svelte action that renders a Lucide icon into an element with Obsidian's `setIcon`, so the
   * icon follows the theme's colours.
   */
  function icon(el: HTMLElement, name: string) {
    setIcon(el, name);
    return { update: (next: string) => setIcon(el, next) };
  }
</script>

<div class="fan-panel">
  {#if model.title}
    <div class="fan-panel-title">FAN · {model.title}</div>
  {/if}
  <div class="fan-panel-heading">Validation</div>
  {#if model.empty}
    <div class="fan-panel-empty">{model.empty}</div>
  {:else}
    {#each model.items as item, i (i)}
      <div
        class="fan-panel-item fan-panel-{item.severity}"
        role="button"
        tabindex="0"
        onclick={() => onSelect(i)}
        onkeydown={(e) => {
          if (e.key === "Enter" || e.key === " ") onSelect(i);
        }}
      >
        <span class="fan-panel-icon" use:icon={ICONS[item.severity]}></span>
        <div class="fan-panel-text">
          <div class="fan-panel-where">Line {item.line} · {item.rule}</div>
          <div class="fan-panel-message">{item.message}</div>
        </div>
        {#if item.fixLabel}
          <button
            class="fan-panel-fix"
            onclick={(e) => {
              e.stopPropagation();
              onFix(i);
            }}
          >
            {item.fixLabel}
          </button>
        {:else if item.canSplit}
          <button
            class="fan-panel-fix"
            onclick={(e) => {
              e.stopPropagation();
              onSplit();
            }}
          >
            Split into child note
          </button>
        {/if}
      </div>
    {/each}
    <div class="fan-panel-summary" class:fan-panel-valid={model.valid}>
      <span class="fan-panel-icon" use:icon={model.valid ? "check" : "circle-x"}></span>
      {model.summary}
    </div>
  {/if}
  {#if model.builder}
    <div class="fan-panel-heading">Builder · findings on the claim</div>
    {#each [{ kind: "premise" as const, caption: "Supports → premise", list: model.builder.premises }, { kind: "defeater" as const, caption: "Contradicts → defeater", list: model.builder.defeaters }] as group (group.kind)}
      <div class="fan-panel-where">{group.caption}</div>
      {#if group.list.length === 0}
        <div class="fan-panel-empty">None linked yet.</div>
      {/if}
      {#each group.list as finding (finding.id)}
        <div class="fan-panel-item fan-panel-finding fan-stance-{group.kind}">
          <div class="fan-panel-text">
            <div class="fan-panel-message">{finding.text}</div>
            <div class="fan-panel-where">{finding.citekey}{finding.cited ? " · cited" : ""}</div>
          </div>
          <button
            class="fan-panel-fix"
            disabled={finding.cited}
            onclick={() => onInsert(group.kind, finding.id)}
          >
            Insert
          </button>
        </div>
      {/each}
    {/each}
  {/if}
</div>
