<script lang="ts">
  import AuthorPicker from "../ui/AuthorPicker.svelte";

  // Floats while texts are selected: give them all one author, or run an action on them.
  // A focuses Author, each action's key runs it, Esc clears; keys typed into a field don't count.
  let {
    count,
    authors,
    onauthor,
    actions,
    onclear,
  }: {
    count: number;
    authors: string[];
    onauthor: (author: string) => void;
    actions: { label: string; key?: string; run: () => void }[];
    onclear: () => void;
  } = $props();

  let picker = $state<ReturnType<typeof AuthorPicker>>();
  const KEY_NAMES: Record<string, string> = { Backspace: "⌫" };
  const keyName = (k: string) => KEY_NAMES[k] ?? k.toUpperCase();
</script>

<!-- Capture phase, so Esc clears the selection before the drawer's own Esc closes it. -->
<svelte:window
  onkeydowncapture={(ev) => {
    const t = ev.target as Element;
    if (ev.metaKey || ev.ctrlKey || ev.altKey || ev.defaultPrevented) return;
    if (t.closest?.("input:not([type=checkbox]), textarea, select, [contenteditable], [popover]"))
      return;
    const action = actions.find((a) => a.key?.toLowerCase() === ev.key.toLowerCase());
    if (ev.key === "Escape") onclear();
    else if (ev.key.toLowerCase() === "a") picker?.focus();
    else if (action) action.run();
    else return;
    ev.preventDefault();
  }}
/>

<div class="bar" role="toolbar" aria-label="Selected texts">
  <strong>{count.toLocaleString()} selected</strong>
  <AuthorPicker bind:this={picker} {authors} onpick={onauthor} placeholder="Author: type or pick" up
  />
  {#each actions as a (a.label)}
    <button type="button" class:danger={a.key === "Backspace"} onclick={a.run}>{a.label}</button>
  {/each}
  <span class="keys" aria-hidden="true"
    >A · {actions
      .filter((a) => a.key)
      .map((a) => keyName(a.key!))
      .join(" · ")} · Esc</span
  >
  <button type="button" class="clear" aria-label="Clear selection" onclick={onclear}>×</button>
</div>

<style>
  .bar {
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

  strong {
    font-weight: var(--weight-bold);
    white-space: nowrap;
  }

  button {
    font-size: var(--text-sm);
    color: inherit;
    background: none;
    border-color: color-mix(in oklab, var(--color-bg) 40%, transparent);
    white-space: nowrap;
  }

  /* The light danger red reads on the ink bar in both themes. */
  .danger {
    color: color-mix(in oklab, var(--color-danger) 55%, var(--color-bg));
  }

  .clear {
    border: none;
  }

  .keys {
    font-size: var(--text-xs);
    opacity: 0.7;
    white-space: nowrap;
  }
</style>
