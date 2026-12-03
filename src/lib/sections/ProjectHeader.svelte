<script lang="ts">
  import { exportName, exportProject } from "../bundle";
  import type { ProjectState } from "../project.svelte";
  import { getProject } from "../store";

  let { p }: { p: ProjectState } = $props();

  const STATUS = {
    new: "Not saved until you add a text",
    saving: "Saving…",
    saved: "Saved in this browser",
    "read-only": "Not saving: open in another tab",
  };

  async function download() {
    p.flush();
    try {
      const stored = await getProject(p.key);
      if (!stored) return;
      const url = URL.createObjectURL(await exportProject(stored));
      const a = document.createElement("a");
      a.href = url;
      a.download = exportName(stored);
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      alert(`Couldn't export: ${(e as Error).message}`);
    }
  }
</script>

<header class="frame">
  <div class="bar">
    <a class="back" href={location.pathname}>◂ Projects</a>
    <input
      class="name"
      aria-label="Project name"
      bind:value={p.name}
      onblur={() => (p.name = p.name.trim() || "Untitled")}
      onkeydown={(ev) => ev.key === "Enter" && ev.currentTarget.blur()}
      disabled={p.taken}
      autocomplete="off"
      spellcheck="false"
    />
    <span class="status" role="status">{STATUS[p.saveStatus]}</span>
    <button type="button" class="quiet" disabled={p.saveStatus === "new"} onclick={download}>
      Export
    </button>
  </div>
  {#if p.charts && p.verdict}
    {@const v = p.verdict}
    <p class="verdict">
      {#if v.provisional}<span class="provisional">Provisional ·</span>{/if}
      {#each v.texts as t, i (i)}{i ? "; " : ""}{t.label} sits with
        <strong>{t.best}</strong>{/each}
      <span class="unit">
        {#if v.loo === "pending"}
          working out the track record…
        {:else if v.loo}
          {v.loo.correct} of {v.loo.total} held-out known texts go back to the right author
        {:else}
          no track record yet: each author has one text
        {/if}
      </span>
    </p>
  {/if}
</header>

<style>
  header {
    gap: var(--space-2);
    padding-bottom: 0;
  }

  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-3);
  }

  .back {
    font-size: var(--text-sm);
    color: var(--color-text-muted);
    text-decoration: none;
  }

  .back:hover {
    color: var(--color-text);
  }

  /* Reads as the page heading; the border shows only on hover and focus. */
  .name {
    flex: 1;
    min-width: 0;
    font-family: var(--font-serif);
    font-size: var(--text-3xl);
    line-height: var(--leading-tight);
    padding: 0 var(--space-1);
    margin-left: calc(-1 * var(--space-1));
    background: none;
    border-color: transparent;
  }

  .name:hover:not(:disabled),
  .name:focus-visible {
    border-color: var(--color-border);
  }

  .status {
    font-size: var(--text-sm);
    color: var(--color-text-muted);
  }

  .verdict {
    font-family: var(--font-serif);
    font-size: var(--text-lg);
    max-width: var(--measure);
  }

  .provisional {
    font-weight: var(--weight-bold);
    color: var(--color-warning);
  }

  .verdict .unit {
    font-family: var(--font-sans);
    font-size: var(--text-sm);
  }
</style>
