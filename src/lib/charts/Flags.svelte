<script lang="ts">
  import { FEATURE_LABELS, FLAGS, type Features } from "../features";
  import { SOURCE_LABELS, sourceTypes, typeMeans } from "../reference";
  import ChartCard from "../ui/ChartCard.svelte";

  let { texts }: { texts: { key: string; label: string; color: string; values: Features }[] } =
    $props();

  const types = sourceTypes();
  const means = typeMeans();
  const rate = (v: number | null) => (v === null ? "not enough text" : v.toFixed(1));

  // Each flag's bars share one scale: its largest rate across your texts and the source types.
  const bars = $derived(
    FLAGS.map((id) => {
      const rows = [
        ...texts.map((t) => ({ key: t.key, label: t.label, color: t.color as string | null, v: t.values[id] })),
        ...types.map((t) => ({
          key: `type:${t}`,
          label: `${SOURCE_LABELS[t]} mean`,
          color: null,
          v: means[t][id],
        })),
      ];
      const max = Math.max(0, ...rows.map((r) => r.v ?? 0));
      return { id, max, rows };
    }),
  );
  // Per flag: the text that uses it most, against the source type that uses it most.
  const takeaway = $derived(
    FLAGS.map((id) => {
      const top = texts
        .filter((t) => t.values[id] !== null)
        .reduce<(typeof texts)[number] | null>((a, b) => (!a || b.values[id]! > a.values[id]! ? b : a), null);
      const type = types.reduce((a, b) => ((means[b][id] ?? 0) > (means[a][id] ?? 0) ? b : a));
      const ref = `${SOURCE_LABELS[type]} mean ${rate(means[type][id])}`;
      if (!top) return `${FEATURE_LABELS[id]} needs more text`;
      return top.values[id]! >= 0.05
        ? `${FEATURE_LABELS[id]} is highest in ${top.label}, ${rate(top.values[id])} per 1,000 words (${ref})`
        : `${FEATURE_LABELS[id]}: none in your texts (${ref})`;
    }).join("; ") + ".",
  );
</script>

<ChartCard id="flags-title" title="Archaic and biblical markers" {takeaway}>
  <div class="flags">
    {#each bars as f (f.id)}
      <h4>{FEATURE_LABELS[f.id]}</h4>
      <div class="bars">
        {#each f.rows as r (r.key)}
          <span class:own={r.color !== null}>{r.label}</span>
          {#if r.v === null}
            <span class="none">not enough text</span>
          {:else}
            <span
              class="bar"
              role="img"
              aria-label={rate(r.v)}
              title={rate(r.v)}
              style:--c={r.color ?? "var(--color-text-muted)"}
              style:width="{f.max ? (r.v / f.max) * 100 : 0}%"
            ></span>
          {/if}
        {/each}
      </div>
    {/each}
  </div>
  {#snippet numbers()}
    <table>
      <caption>Rate per 1,000 words; your texts first, then each source type's mean.</caption>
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
  {/snippet}
  {#snippet howTo()}
    <p>
      Two markers of older or biblical English, as rates per 1,000 words: archaic words (thee, thou,
      ye, -eth verbs, and art or -est beside thou) and sentences that open with "And". Your texts are in
      colour; grey bars are each kind of writing in the reference corpus, the baseline. Each
      marker's bars share one scale.
    </p>
  {/snippet}
</ChartCard>

<style>
  h4 {
    margin: 0;
    font-size: var(--text-sm);
    font-weight: var(--weight-bold);
  }

  .flags {
    display: grid;
    gap: var(--space-2);
  }

  .none {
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

  .own {
    font-weight: var(--weight-bold);
  }
</style>
