<script lang="ts">
  import type { ProjectState } from "../project.svelte";
  import TextsTable from "../texts/TextsTable.svelte";

  let { p }: { p: ProjectState } = $props();

  const on = $derived(p.samples.filter((s) => s.on).length);
  const VIEWS = [
    ["all", "All"],
    ["on", "Analysed"],
    ["off", "Set aside"],
  ] as const;
  const countOf = (v: (typeof VIEWS)[number][0]) =>
    v === "all" ? p.samples.length : v === "on" ? on : p.samples.length - on;
</script>

<!-- ⌘A selects every text shown, while focus is in the list and not in a field. -->
<svelte:window
  onkeydown={(ev) => {
    if (p.taken || !(ev.metaKey || ev.ctrlKey) || ev.key.toLowerCase() !== "a") return;
    const t = ev.target as Element;
    if (!t.closest?.("#texts") || t.closest("input:not([type=checkbox]), textarea, select")) return;
    ev.preventDefault();
    p.pickAll();
  }}
/>

<section id="texts" aria-labelledby="texts-title" inert={p.taken}>
  <div class="head">
    <h2 id="texts-title">Texts</h2>
    <span class="count">
      {on.toLocaleString()} of {p.samples.length.toLocaleString()} analysed · {p.shown.length} on the
      radar
    </span>
  </div>
  <div class="actions">
    <button type="button" class="add" onclick={() => p.openDrawer(null)}>+ Add text</button>
    <label class="file">
      Add files
      <input
        type="file"
        accept=".txt,text/plain"
        multiple
        onchange={async (ev) => {
          const input = ev.currentTarget;
          await p.load(input.files);
          input.value = "";
        }}
      />
    </label>
    <div class="chips" role="group" aria-label="Show">
      {#each VIEWS as [v, label] (v)}
        <button type="button" aria-pressed={p.view === v} onclick={() => p.setView(v)}
          >{label} <span class="n">{countOf(v).toLocaleString()}</span></button
        >
      {/each}
    </div>
  </div>
  <TextsTable {p} />
</section>

<style>
  section {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-3);
  }

  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-4);
  }

  .count {
    color: var(--color-text-muted);
    font-size: var(--text-sm);
  }

  .file {
    font-size: var(--text-sm);
    padding: var(--space-1) var(--space-3);
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    cursor: pointer;
  }

  .file:focus-within {
    outline: var(--chart-stroke) solid var(--color-accent);
  }

  .file input {
    position: absolute;
    opacity: 0;
    width: var(--border-width);
    height: var(--border-width);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  button.add {
    font-size: var(--text-sm);
  }

  .chips {
    display: flex;
    gap: var(--space-1);
    margin-left: auto;
  }

  .chips button {
    font-size: var(--text-xs);
    padding: var(--space-1) var(--space-3);
    border-radius: var(--radius-lg);
  }

  .chips button[aria-pressed="true"] {
    color: var(--color-bg);
    background: var(--color-text);
    border-color: var(--color-text);
  }

  .n {
    font-variant-numeric: tabular-nums;
  }
</style>
