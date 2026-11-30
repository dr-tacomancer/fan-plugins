<!--
  The FAN panel's content: validation rows for the active note (mockup 2, "Validation").
  Plain data in, callbacks out; the ItemView in FanPanel.ts owns the vault and the editor.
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
  }

  let { onSelect, onFix }: Props = $props();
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
        {#if item.canFix}
          <button
            class="fan-panel-fix"
            onclick={(e) => {
              e.stopPropagation();
              onFix(i);
            }}
          >
            Wrap in &lt; &gt;
          </button>
        {/if}
      </div>
    {/each}
    <div class="fan-panel-summary" class:fan-panel-valid={model.valid}>
      <span class="fan-panel-icon" use:icon={model.valid ? "check" : "circle-x"}></span>
      {model.summary}
    </div>
  {/if}
</div>
