<script lang="ts">
  import type { Snippet } from "svelte";

  // A non-modal panel on the right: the page behind stays usable. Esc or × closes it and hands
  // focus back to whatever had it when the drawer opened.
  let {
    open,
    label,
    onclose,
    inert = false,
    children,
  }: { open: boolean; label: string; onclose: () => void; inert?: boolean; children: Snippet } =
    $props();

  // Whatever focus last came from outside the drawer: the latest Edit button, not the first.
  let opener: HTMLElement | null = null;
  $effect(() => {
    if (!open) return;
    opener = document.activeElement as HTMLElement | null;
    document.body.classList.add("drawer-open");
    return () => {
      document.body.classList.remove("drawer-open");
      if (opener?.isConnected) opener.focus();
    };
  });
</script>

<svelte:window
  onkeydown={(ev) => {
    if (!open || ev.key !== "Escape" || ev.defaultPrevented) return;
    // Esc there closes a suggestion list or a select's menu first.
    if ((ev.target as Element).closest?.("select, input[list]")) return;
    onclose();
  }}
/>

{#if open}
  <aside
    aria-label={label}
    {inert}
    onfocusin={(ev) => {
      const from = ev.relatedTarget as HTMLElement | null;
      if (from && !ev.currentTarget.contains(from)) opener = from;
    }}
  >
    <button type="button" class="quiet close" aria-label="Close" onclick={onclose}>×</button>
    {@render children()}
  </aside>
{/if}

<style>
  aside {
    position: fixed;
    inset-block: 0;
    inset-inline-end: 0;
    z-index: var(--z-modal);
    inline-size: min(var(--drawer-width), 100vw);
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-4);
    background: var(--color-surface);
    border-inline-start: var(--border-width) solid var(--color-border);
    box-shadow: var(--shadow-2);
    overflow-y: auto;
  }

  .close {
    align-self: flex-end;
    font-size: var(--text-lg);
    line-height: 1;
  }
</style>
