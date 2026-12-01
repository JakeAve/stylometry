<script lang="ts">
  import type { Snippet } from "svelte";

  // One sentence saying what a view is missing or leaning on, in place of (or above) its figure.
  let { children }: { children: Snippet } = $props();
</script>

<p class="notice" role="note">{@render children()}</p>

<style>
  .notice {
    max-width: var(--measure);
    padding: var(--space-2) var(--space-3);
    font-size: var(--text-sm);
    color: var(--color-text-muted);
    border-left: var(--chart-stroke) solid var(--color-border);
  }
</style>
