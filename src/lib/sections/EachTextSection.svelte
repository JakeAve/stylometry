<script lang="ts">
  import { CAP } from "../entries";
  import { AXES, FEATURE_LABELS, type FeatureId } from "../features";
  import Flags from "../Flags.svelte";
  import { MIN_WORDS, type ProjectState } from "../project.svelte";
  import Radar from "../Radar.svelte";
  import {
    cosineDelta,
    SOURCE_LABELS,
    sourceTypes,
    typeMeans,
    zScore,
    type SourceType,
  } from "../reference";

  let { p }: { p: ProjectState } = $props();

  const UNITS: Partial<Record<FeatureId, string>> = {
    sentenceLength: "log words per sentence",
    wordLength: "letters per word",
    richness: "type-token ratio, 100-word window",
    rhythm: "std of log sentence length",
  };
  const types = sourceTypes();
  const means = typeMeans();
  let overlayType = $state<SourceType | "">("");

  const series = $derived(
    p.shown.filter((e) => !e.hidden).map((e) => ({ label: e.label, slot: e.slot, zs: e.zs })),
  );
  const overlay = $derived(
    overlayType ? AXES.map((id) => zScore(id, means[overlayType as SourceType][id])) : undefined,
  );
  const rows = AXES.flatMap((id) =>
    id === "involvement" ? [id, "involvementUnquoted" as const] : [id],
  );

  const fmt = (v: number | null, digits: number) =>
    v === null ? "not enough text" : v.toFixed(digits);
  const signed = (z: number | null) => (z !== null && z > 0 ? "+" : "") + fmt(z, 2);
</script>

<section id="each-text" aria-labelledby="each-text-title">
  <h2 id="each-text-title">Each text</h2>
  <p class="hint">How each text writes against writing in general (the reference corpus).</p>
  {#if p.plottable.length}
    <div class="pair">
      <section aria-labelledby="radar-title">
        <div class="radar-head">
          <h3 id="radar-title">Style radar</h3>
          <label>
            Overlay
            <select bind:value={overlayType}>
              <option value="">None</option>
              {#each types as t (t)}<option value={t}>{SOURCE_LABELS[t]} mean</option>{/each}
            </select>
          </label>
        </div>
        <Radar
          axes={AXES.map((id) => FEATURE_LABELS[id])}
          {series}
          {overlay}
          overlayLabel={overlayType ? SOURCE_LABELS[overlayType] : undefined}
        />
        <div class="on-radar" role="group" aria-label="On the radar">
          {#each p.shown as e (e.key)}
            <span class="chip" class:hidden={e.hidden}>
              <button
                type="button"
                aria-label="Show {e.label}"
                aria-pressed={!e.hidden}
                onclick={() => p.toggleHidden(e.key)}
              >
                <span class="key" style:--c="var(--series-{e.slot})"></span>{e.label}
              </button>
              <button
                type="button"
                class="remove"
                aria-label="Take {e.label} off the radar"
                onclick={() => p.togglePlot(e.key)}>×</button
              >
            </span>
          {/each}
          {#if p.addable.length}
            <select
              aria-label="Add to the radar"
              disabled={p.entries.length >= CAP}
              value=""
              onchange={(ev) => {
                p.togglePlot(ev.currentTarget.value);
                ev.currentTarget.value = "";
              }}
            >
              <option value="">
                {p.entries.length < CAP ? "+ Add to radar" : `Radar full (${CAP})`}
              </option>
              {#each p.addable as a (a.key)}
                <option value={a.key}>{a.label}</option>
              {/each}
            </select>
          {/if}
        </div>

        <details>
          <summary>Details</summary>
          <p class="hint">
            Each axis is the distance from the reference mean in standard deviations, clipped to ±3.
          </p>
          <div class="scroll">
            <table>
              <caption>z-score, with the raw value beneath.</caption>
              <thead>
                <tr>
                  <th scope="col">Axis</th>
                  {#each p.shown as e (e.key)}<th scope="col">{e.label}</th>{/each}
                </tr>
              </thead>
              <tbody>
                {#each rows as id (id)}
                  <tr class:secondary={id === "involvementUnquoted"}>
                    <th scope="row">
                      {FEATURE_LABELS[id]}
                      <span class="unit">{UNITS[id] ?? "per 1,000 words"}</span>
                    </th>
                    {#each p.shown as e (e.key)}
                      {@const v = e.m.values[id]}
                      <td>
                        {signed(zScore(id, v))}
                        <span class="unit">{fmt(v, v !== null && Math.abs(v) < 10 ? 2 : 1)}</span>
                      </td>
                    {/each}
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>

          {#if p.shown.length > 1}
            <div class="scroll">
              <table>
                <caption>
                  Cosine Delta on the eight radar z-scores: 0 is the same profile, 1 unrelated, 2
                  opposite.
                </caption>
                <thead>
                  <tr>
                    <td></td>
                    {#each p.shown as e (e.key)}<th scope="col">{e.label}</th>{/each}
                  </tr>
                </thead>
                <tbody>
                  {#each p.shown as a (a.key)}
                    <tr>
                      <th scope="row">{a.label}</th>
                      {#each p.shown as b (b.key)}
                        <td>{a === b ? "—" : fmt(cosineDelta(a.zs, b.zs), 2)}</td>
                      {/each}
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
          {/if}
        </details>
      </section>

      {#if p.shown.length}
        <Flags
          texts={p.shown.map((e) => ({
            key: e.key,
            label: e.label,
            slot: e.slot,
            values: e.m.values,
          }))}
        />
      {/if}
    </div>
  {:else}
    <p class="hint">Needs a ticked text of {MIN_WORDS} words or more to show how it writes.</p>
  {/if}
</section>

<style>
  section {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-3);
    align-content: start;
  }

  .pair {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-6);
  }

  @media (min-width: 64rem) {
    .pair {
      grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
    }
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
    color: var(--color-text-muted);
  }

  .radar-head select {
    margin-left: var(--space-2);
  }

  td {
    font-family: var(--font-mono);
  }

  .secondary th {
    padding-left: var(--space-6);
  }

  .secondary {
    color: var(--color-text-muted);
  }

  .on-radar {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: var(--space-2);
  }

  .chip {
    display: inline-flex;
    align-items: center;
    font-size: var(--text-sm);
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-lg);
    background: var(--color-surface);
  }

  .chip button {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    border: none;
    background: none;
    border-radius: var(--radius-lg);
  }

  .chip .remove {
    padding-left: var(--space-1);
    color: var(--color-text-muted);
  }

  .chip.hidden {
    border-style: dashed;
    color: var(--color-text-muted);
  }

  .chip.hidden .key {
    opacity: 0.4;
  }

  .on-radar select {
    font-size: var(--text-sm);
  }
</style>
