<script lang="ts">
  import { AXES, FEATURE_LABELS, measure, type FeatureId } from "./lib/features";
  import Flags from "./lib/Flags.svelte";
  import Radar from "./lib/Radar.svelte";
  import { SOURCE_LABELS, sourceTypes, typeMeans, zScore, type SourceType } from "./lib/reference";

  const MIN_WORDS = 100;
  const CONFIDENT_WORDS = 500;
  const UNITS: Partial<Record<FeatureId, string>> = {
    sentenceLength: "log words per sentence",
    wordLength: "letters per word",
    richness: "type-token ratio, 100-word window",
    rhythm: "std of log sentence length",
  };

  const types = sourceTypes();
  const means = typeMeans();

  let text = $state("");
  let overlayType = $state<SourceType | "">("");

  const m = $derived(measure(text));
  const axes = $derived(AXES.map((id) => ({ label: FEATURE_LABELS[id], z: zScore(id, m.values[id]) })));
  const overlay = $derived(
    overlayType ? AXES.map((id) => zScore(id, means[overlayType as SourceType][id])) : undefined,
  );
  const rows = $derived(
    AXES.flatMap((id) => (id === "involvement" ? [id, "involvementUnquoted" as const] : [id])),
  );

  const fmt = (v: number | null, digits: number) => (v === null ? "not enough text" : v.toFixed(digits));
  const signed = (z: number | null) => (z !== null && z > 0 ? "+" : "") + fmt(z, 2);
</script>

<main>
  <h1>Stylometry</h1>
  <p class="lede">
    Paste a text to see where its style falls against a reference corpus. It is measured in this
    page; nothing is sent or saved.
  </p>

  <label for="text">Text</label>
  <textarea id="text" bind:value={text} rows="10" spellcheck="false" autocomplete="off"></textarea>
  <p class="count">{m.words.toLocaleString()} words</p>

  {#if m.words < MIN_WORDS}
    <p class="notice">Paste at least 100 words.</p>
  {:else}
    {#if m.words < CONFIDENT_WORDS}
      <p class="notice">Under 500 words: treat these results as low confidence.</p>
    {/if}

    <section aria-labelledby="radar-title">
      <div class="radar-head">
        <h2 id="radar-title">Style radar</h2>
        <label>
          Overlay
          <select bind:value={overlayType}>
            <option value="">None</option>
            {#each types as t (t)}<option value={t}>{SOURCE_LABELS[t]} mean</option>{/each}
          </select>
        </label>
      </div>
      <p class="hint">Distance from the reference mean in standard deviations, clipped to ±3.</p>
      <Radar {axes} {overlay} overlayLabel={overlayType ? SOURCE_LABELS[overlayType] : undefined} />

      <div class="scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Axis</th>
              <th scope="col">Value</th>
              <th scope="col">z-score</th>
            </tr>
          </thead>
          <tbody>
            {#each rows as id (id)}
              {@const v = m.values[id]}
              <tr class:secondary={id === "involvementUnquoted"}>
                <th scope="row">
                  {FEATURE_LABELS[id]}
                  <span class="unit">{UNITS[id] ?? "per 1,000 words"}</span>
                </th>
                <td>{fmt(v, v !== null && Math.abs(v) < 10 ? 2 : 1)}</td>
                <td>{signed(zScore(id, v))}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </section>

    <Flags values={m.values} />
  {/if}
</main>

<style>
  main {
    max-width: var(--measure);
    margin: 0 auto;
    padding: var(--space-6) var(--space-4);
    display: grid;
    gap: var(--space-4);
  }

  h1 {
    font-size: var(--text-3xl);
    line-height: var(--leading-tight);
    margin: 0;
  }

  h2 {
    font-size: var(--text-xl);
    line-height: var(--leading-tight);
    margin: 0;
  }

  p {
    margin: 0;
  }

  .lede,
  .count,
  .hint,
  .unit {
    color: var(--color-text-muted);
  }

  .count,
  .hint {
    font-size: var(--text-sm);
  }

  label {
    font-weight: var(--weight-bold);
  }

  textarea,
  select {
    font: inherit;
    color: var(--color-text);
    background: var(--color-surface);
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-md);
  }

  textarea {
    padding: var(--space-3);
    resize: vertical;
    margin-top: calc(-1 * var(--space-3));
  }

  select {
    padding: var(--space-1) var(--space-2);
    font-weight: var(--weight-normal);
    margin-left: var(--space-2);
  }

  textarea:focus-visible,
  select:focus-visible {
    outline: var(--chart-stroke) solid var(--color-accent);
    outline-offset: var(--border-width);
  }

  .notice {
    padding: var(--space-3) var(--space-4);
    background: var(--color-surface);
    border: var(--border-width) solid var(--color-border);
    border-left: var(--chart-stroke) solid var(--color-accent);
    border-radius: var(--radius-sm);
  }

  section {
    display: grid;
    gap: var(--space-3);
  }

  .radar-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--space-2);
  }

  .radar-head label {
    font-size: var(--text-sm);
  }

  .scroll {
    overflow-x: auto;
  }

  table {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--text-sm);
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

  thead th {
    color: var(--color-text-muted);
  }

  tbody th {
    font-weight: var(--weight-normal);
  }

  td {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
  }

  .secondary th {
    padding-left: var(--space-6);
  }

  .secondary {
    color: var(--color-text-muted);
  }

  .unit {
    display: block;
    font-size: var(--text-xs);
  }
</style>
