<script lang="ts">
  import type { Snippet } from "svelte";
  import Notice from "./Notice.svelte";

  // Every chart reads the same way: title and controls, a takeaway sentence, the figure, its
  // legend, then Numbers and How to read this behind disclosures. `missing` replaces everything
  // under the title with one sentence, so the card and its anchor stay put. `pending` (no result
  // yet) shows "Working it out…" over the takeaway, which is then a draft of the same shape held
  // unseen for its height, and a still block sized by `figureHeight` (px) or `figureRatio`
  // (width / height), so nothing below moves when the result arrives; Numbers waits too.
  // `updating` keeps the last result with a note in the title row.
  type Props = {
    id: string;
    title: string;
    takeaway?: string;
    missing?: string | null;
    // The result leans on a fallback: "Provisional" leads the takeaway.
    provisional?: boolean;
    pending?: boolean;
    updating?: boolean;
    figureHeight?: number;
    figureRatio?: number;
    controls?: Snippet;
    legend?: Snippet;
    numbers?: Snippet;
    howTo?: Snippet;
    children?: Snippet;
  };
  let {
    id,
    title,
    takeaway,
    missing,
    provisional,
    pending,
    updating,
    figureHeight,
    figureRatio,
    controls,
    legend,
    numbers,
    howTo,
    children,
  }: Props = $props();
</script>

<section class="card" aria-labelledby={id}>
  <header>
    <h3 {id}>{title}</h3>
    {#if updating && !pending}<span class="hint" role="status">Updating…</span>{/if}
    {#if controls && !missing}<div class="controls">{@render controls()}</div>{/if}
  </header>
  {#if missing}
    <Notice>{missing}</Notice>
  {:else}
    {#if pending}
      <p class="takeaway working" role="status">
        <span>Working it out…</span>
        <span class="draft" aria-hidden="true"
          >{#if provisional}<strong>Provisional:</strong>{/if} {takeaway}</span
        >
      </p>
      <div
        class="skeleton"
        style:height={figureHeight ? `${figureHeight}px` : undefined}
        style:aspect-ratio={figureRatio}
      ></div>
    {:else}
      {#if takeaway}<p class="takeaway">
          {#if provisional}<strong class="provisional">Provisional:</strong>{/if}
          {takeaway}
        </p>{/if}
      {#if children}<div class="figure">{@render children()}</div>{/if}
    {/if}
    {#if legend}<div class="legend">{@render legend()}</div>{/if}
    {#if numbers}
      <details>
        <summary>Numbers</summary>
        {#if pending}<p class="hint">Working it out…</p>
        {:else}<div class="scroll">{@render numbers()}</div>{/if}
      </details>
    {/if}
    {#if howTo}
      <details>
        <summary>How to read this</summary>
        <div class="how">{@render howTo()}</div>
      </details>
    {/if}
  {/if}
</section>

<style>
  .card {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
    gap: var(--space-3);
    padding: var(--space-4);
    background: var(--color-surface);
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-md);
  }

  header {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--space-2) var(--space-4);
  }

  .controls {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-2) var(--space-3);
    font-size: var(--text-sm);
    color: var(--color-text-muted);
  }

  .takeaway {
    max-width: var(--measure);
    font-family: var(--font-serif);
    font-size: var(--text-lg);
  }

  .provisional {
    color: var(--color-warning);
  }

  /* Still, by design: nothing animates on load. */
  .skeleton {
    background: var(--color-bg);
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-md);
  }

  .working {
    display: grid;
    color: var(--color-text-muted);
  }

  .working > * {
    grid-area: 1 / 1;
  }

  .draft {
    visibility: hidden;
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-4);
    font-size: var(--text-sm);
  }

  .how {
    display: grid;
    gap: var(--space-2);
    max-width: var(--measure);
    font-size: var(--text-sm);
    color: var(--color-text-muted);
  }
</style>
