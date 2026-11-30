<script lang="ts">
  import { FEATURE_LABELS, FLAGS, type Features } from "./features";
  import { SOURCE_LABELS, sourceTypes, typeMeans } from "./reference";

  let { texts }: { texts: { label: string; values: Features }[] } = $props();

  const types = sourceTypes();
  const means = typeMeans();
  const rate = (v: number | null) => (v === null ? "not enough text" : v.toFixed(1));
</script>

<section aria-labelledby="flags-title">
  <h2 id="flags-title">Flags</h2>
  <div class="scroll">
    <table>
      <caption>Rate per 1,000 words, beside each source type's mean.</caption>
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
</section>

<style>
  h2 {
    font-size: var(--text-xl);
    line-height: var(--leading-tight);
    margin: 0 0 var(--space-3);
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
