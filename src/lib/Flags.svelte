<script lang="ts">
  import { FEATURE_LABELS, FLAGS, type Features } from "./features";
  import { SOURCE_LABELS, sourceTypes, typeMeans } from "./reference";

  let { texts }: { texts: { key: string; label: string; slot: number; values: Features }[] } = $props();

  const types = sourceTypes();
  const means = typeMeans();
  const rate = (v: number | null) => (v === null ? "not enough text" : v.toFixed(1));

  // Each flag's bars share one scale: its largest rate across your texts and the source types.
  const bars = $derived(
    FLAGS.map((id) => {
      const rows = [
        ...texts.map((t) => ({ key: t.key, label: t.label, slot: t.slot as number | null, v: t.values[id] })),
        ...types.map((t) => ({ key: `type:${t}`, label: `${SOURCE_LABELS[t]} mean`, slot: null, v: means[t][id] })),
      ];
      const max = Math.max(0, ...rows.map((r) => r.v ?? 0));
      return { id, max, rows };
    }),
  );
</script>

<section aria-labelledby="flags-title">
  <h2 id="flags-title">Flags</h2>
  {#each bars as f (f.id)}
    <h3>{FEATURE_LABELS[f.id]}</h3>
    <div class="bars">
      {#each f.rows as r (r.key)}
        <span class:own={r.slot !== null}>{r.label}</span>
        {#if r.v === null}
          <span class="none">not enough text</span>
        {:else}
          <span
            class="bar"
            role="img"
            aria-label={rate(r.v)}
            title={rate(r.v)}
            style:--c={r.slot === null ? "var(--color-text-muted)" : `var(--series-${r.slot})`}
            style:width="{f.max ? (r.v / f.max) * 100 : 0}%"
          ></span>
        {/if}
      {/each}
    </div>
  {/each}
  <details>
    <summary>Details</summary>
  <div class="scroll">
    <table>
      <caption>Rate per 1,000 words; your texts in colour, each source type's mean in grey.</caption>
      <thead>
        <tr>
          <th scope="col">Flag</th>
          {#each texts as t, i (i)}<th scope="col" class="own">{t.label}</th>{/each}
          {#each types as t (t)}<th scope="col">{SOURCE_LABELS[t]}</th>{/each}
        </tr>
      </thead>
      <tbody>
        {#each FLAGS as id (id)}
          <tr>
            <th scope="row">{FEATURE_LABELS[id]}</th>
            {#each texts as t, i (i)}<td class="own">{rate(t.values[id])}</td>{/each}
            {#each types as t (t)}<td>{rate(means[t][id])}</td>{/each}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  </details>
</section>

<style>
  h2 {
    font-size: var(--text-xl);
    line-height: var(--leading-tight);
    margin: 0 0 var(--space-2);
  }

  h3 {
    font-size: var(--text-sm);
    margin: var(--space-3) 0 var(--space-1);
  }

  .none {
    margin: 0;
    font-size: var(--text-sm);
    color: var(--color-text-muted);
  }

  .bars {
    display: grid;
    grid-template-columns: max-content 1fr;
    align-items: center;
    gap: var(--space-1) var(--space-3);
    font-size: var(--text-sm);
  }

  .bar {
    /* A zero rate still shows a sliver, so it reads as measured rather than missing. */
    min-width: var(--border-width);
    height: var(--space-3);
    background: var(--c);
    border-radius: var(--radius-sm);
  }

  details {
    margin-top: var(--space-3);
  }

  .scroll {
    overflow-x: auto;
  }

  table {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--text-sm);
  }

  caption {
    text-align: left;
    color: var(--color-text-muted);
    padding-bottom: var(--space-2);
  }

  th,
  td {
    padding: var(--space-2) var(--space-3);
    border-bottom: var(--border-width) solid var(--color-border);
    text-align: right;
    vertical-align: top;
  }

  th:first-child {
    text-align: left;
  }

  tbody th {
    font-weight: var(--weight-normal);
  }

  thead th {
    color: var(--color-text-muted);
    font-weight: var(--weight-bold);
  }

  td {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
  }

  .own {
    font-weight: var(--weight-bold);
  }
</style>
