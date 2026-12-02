<script lang="ts">
  // One line saying what just changed, with its actions (Undo). Announced to screen readers.
  let {
    toast,
  }: { toast: { text: string; actions: { label: string; run: () => void }[] } | null } = $props();
</script>

<div class="region" role="status">
  {#if toast}
    <div class="toast">
      <span>{toast.text}</span>
      {#each toast.actions as a (a.label)}
        <button type="button" onclick={a.run}>{a.label}</button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .region:empty {
    display: none;
  }

  .toast {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-2) var(--space-3) var(--space-2) var(--space-4);
    font-size: var(--text-sm);
    color: var(--color-bg);
    background: var(--color-text);
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-2);
  }

  button {
    font-size: var(--text-sm);
    color: inherit;
    background: none;
    border-color: color-mix(in oklab, var(--color-bg) 40%, transparent);
  }
</style>
