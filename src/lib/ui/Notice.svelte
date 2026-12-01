<script lang="ts">
  import type { Snippet } from "svelte";

  // One sentence saying what a view is missing or leaning on, in place of (or above) its figure.
  // `warning` is for a result to read with caution: tinted, with a mark, so it isn't skimmed past.
  let { children, warning = false }: { children: Snippet; warning?: boolean } = $props();
</script>

<div class="notice" class:warning role="note">
  {#if warning}<span class="mark" aria-hidden="true">!</span>{/if}
  <div class="body">{@render children()}</div>
</div>

<style>
  .notice {
    display: flex;
    gap: var(--space-3);
    max-width: var(--measure);
    padding: var(--space-2) var(--space-3);
    font-size: var(--text-sm);
    color: var(--color-text-muted);
    border-left: var(--chart-stroke) solid var(--color-border);
  }

  .body {
    display: grid;
    gap: var(--space-2);
  }

  .warning {
    max-width: none;
    padding: var(--space-3) var(--space-4);
    color: var(--color-text);
    background: var(--color-warning-bg);
    border-left-color: var(--color-warning);
    border-radius: 0 var(--radius-md) var(--radius-md) 0;
  }

  .warning .body {
    max-width: var(--measure);
  }

  .mark {
    flex: none;
    display: grid;
    place-items: center;
    inline-size: 1.25rem;
    block-size: 1.25rem;
    border-radius: 50%;
    font-size: var(--text-xs);
    font-weight: var(--weight-bold);
    color: var(--color-warning-bg);
    background: var(--color-warning);
  }

  .warning :global(strong) {
    color: var(--color-warning);
  }
</style>
