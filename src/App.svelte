<script lang="ts">
  import { AXES, FEATURE_LABELS, measure, type FeatureId } from "./lib/features";
  import { candidatesFrom, splitTexts, tokens } from "./lib/attribution";
  import Attribution from "./lib/Attribution.svelte";
  import Flags from "./lib/Flags.svelte";
  import Radar from "./lib/Radar.svelte";
  import {
    cosineDelta,
    SOURCE_LABELS,
    sourceTypes,
    typeMeans,
    zScore,
    type SourceType,
  } from "./lib/reference";

  const MIN_WORDS = 100;
  const CONFIDENT_WORDS = 500;
  const UNITS: Partial<Record<FeatureId, string>> = {
    sentenceLength: "log words per sentence",
    wordLength: "letters per word",
    richness: "type-token ratio, 100-word window",
    rhythm: "std of log sentence length",
  };
  // One per categorical colour; a fifth would have to reuse a hue.
  const SLOTS = [1, 2, 3, 4];

  const types = sourceTypes();
  const means = typeMeans();

  type Entry = { slot: number; name: string; text: string };
  let entries = $state<Entry[]>([{ slot: 1, name: "Text 1", text: "" }]);
  let overlayType = $state<SourceType | "">("");

  // Candidate authors for attribution, each with a block of known texts.
  type Known = { name: string; text: string };
let known = $state<Known[]>([
    { name: "Author A", text: "" },
    { name: "Author B", text: "" },
  ]);

  async function addFiles(i: number, input: HTMLInputElement) {
    for (const f of input.files ?? []) {
      known[i].text += `${known[i].text.trim() ? "\n\n" : ""}--- ${f.name}\n\n${await f.text()}`;
    }
    input.value = "";
  }

  function add() {
    const slot = SLOTS.find((n) => !entries.some((e) => e.slot === n))!;
    entries.push({ slot, name: `Text ${slot}`, text: "" });
  }

  // Loads one .txt file into a text slot, naming the slot after the file if it still has its default name.
  async function loadFile(i: number, input: HTMLInputElement) {
    const f = input.files?.[0];
    if (!f) return;
    entries[i].text = await f.text();
    if (/^Text \d+$/.test(entries[i].name)) entries[i].name = f.name.replace(/\.txt$/i, "");
    input.value = "";
  }

  const measured = $derived(entries.map((e) => ({ ...e, m: measure(e.text) })));
  const shown = $derived(
    measured
      .filter((e) => e.m.words >= MIN_WORDS)
      .map((e) => ({ ...e, zs: AXES.map((id) => zScore(id, e.m.values[id])) })),
  );
  const series = $derived(shown.map((e) => ({ label: e.name, slot: e.slot, zs: e.zs })));
  const overlay = $derived(
    overlayType ? AXES.map((id) => zScore(id, means[overlayType as SourceType][id])) : undefined,
  );
  const rows = $derived(
    AXES.flatMap((id) => (id === "involvement" ? [id, "involvementUnquoted" as const] : [id])),
  );

  // Reads only each block's text, so renaming an author doesn't redo it; the cache keeps an edit
  // from re-tokenizing every other known text.
  let tokenCache = new Map<string, string[]>();
  const knownTexts = $derived.by(() => {
    const next = new Map<string, string[]>();
    const out = known.map((k) =>
      splitTexts(k.text).map((p) => {
        const toks = tokenCache.get(p.text) ?? tokens(p.text);
        next.set(p.text, toks);
        return { label: p.label, toks };
      }),
    );
    tokenCache = next;
    return out;
  });
  const ready = $derived(
    known
      .map((k, i) => ({ author: k.name.trim() || `Author ${i + 1}`, texts: knownTexts[i] }))
      .filter((a) => a.texts.length >= 2),
  );
  const candidates = $derived(
    new Set(ready.map((a) => a.author)).size >= 2 ? candidatesFrom(ready) : null,
  );

  const fmt = (v: number | null, digits: number) => (v === null ? "not enough text" : v.toFixed(digits));
  const signed = (z: number | null) => (z !== null && z > 0 ? "+" : "") + fmt(z, 2);
</script>

<main>
  <h1>Stylometry</h1>
  <p class="lede">
    Paste up to four texts to see where their styles fall against a reference corpus and against
    each other. They are measured in this page; nothing is sent or saved.
  </p>

  {#each measured as e, i (e.slot)}
    <div class="entry">
      <div class="entry-head">
        <span class="key" style:--c="var(--series-{e.slot})"></span>
        <input aria-label="Name of text {i + 1}" bind:value={entries[i].name} autocomplete="off" />
        <label class="file">
          Load file
          <input type="file" accept=".txt,text/plain" onchange={(ev) => loadFile(i, ev.currentTarget)} />
        </label>
        {#if entries.length > 1}
          <button type="button" class="quiet" onclick={() => entries.splice(i, 1)}>Remove</button>
        {/if}
      </div>
      <textarea
        aria-label="{e.name} text"
        bind:value={entries[i].text}
        rows="6"
        spellcheck="false"
        autocomplete="off"
      ></textarea>
      <p class="count">
        {e.m.words.toLocaleString()} words{#if e.m.words < MIN_WORDS}. Paste at least 100 words.
        {:else if e.m.words < CONFIDENT_WORDS}. Under 500 words: treat these results as low
          confidence.{/if}
      </p>
    </div>
  {/each}
  {#if entries.length < SLOTS.length}
    <button type="button" class="add" onclick={add}>Add text</button>
  {/if}

  {#if shown.length}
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
      <Radar
        axes={AXES.map((id) => FEATURE_LABELS[id])}
        {series}
        {overlay}
        overlayLabel={overlayType ? SOURCE_LABELS[overlayType] : undefined}
      />

      <div class="scroll">
        <table>
          <caption>z-score, with the raw value beneath.</caption>
          <thead>
            <tr>
              <th scope="col">Axis</th>
              {#each shown as e (e.slot)}<th scope="col">{e.name}</th>{/each}
            </tr>
          </thead>
          <tbody>
            {#each rows as id (id)}
              <tr class:secondary={id === "involvementUnquoted"}>
                <th scope="row">
                  {FEATURE_LABELS[id]}
                  <span class="unit">{UNITS[id] ?? "per 1,000 words"}</span>
                </th>
                {#each shown as e (e.slot)}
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
    </section>

    {#if shown.length > 1}
      <section aria-labelledby="distance-title">
        <h2 id="distance-title">Distance</h2>
        <div class="scroll">
          <table>
            <caption>
              Cosine Delta on the eight radar z-scores: 0 is the same profile, 1 unrelated, 2
              opposite.
            </caption>
            <thead>
              <tr>
                <td></td>
                {#each shown as e (e.slot)}<th scope="col">{e.name}</th>{/each}
              </tr>
            </thead>
            <tbody>
              {#each shown as a (a.slot)}
                <tr>
                  <th scope="row">{a.name}</th>
                  {#each shown as b (b.slot)}
                    <td>{a === b ? "—" : fmt(cosineDelta(a.zs, b.zs), 2)}</td>
                  {/each}
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </section>
    {/if}

    <section aria-labelledby="attribution-title">
      <h2 id="attribution-title">Attribution</h2>
      <p class="hint">
        Paste known texts for each candidate author, starting each with a line <code>---</code>
        (anything after the dashes becomes its label), or add .txt files. Each author needs at least
        two texts; your texts above are then compared with them.
      </p>
      {#each known as k, i (i)}
        {@const words = knownTexts[i].reduce((n, t) => n + t.toks.length, 0)}
        <div class="entry">
          <div class="entry-head">
            <input aria-label="Name of author {i + 1}" bind:value={known[i].name} autocomplete="off" />
            <label class="file">
              Add files
              <input
                type="file"
                accept=".txt,text/plain"
                multiple
                onchange={(ev) => addFiles(i, ev.currentTarget)}
              />
            </label>
            {#if known.length > 2}
              <button type="button" class="quiet" onclick={() => known.splice(i, 1)}>Remove</button>
            {/if}
          </div>
          <textarea
            aria-label="Known texts by {k.name}"
            bind:value={known[i].text}
            rows="4"
            spellcheck="false"
            autocomplete="off"
          ></textarea>
          <p class="count">
            {knownTexts[i].length} texts, {words.toLocaleString()} words
          </p>
        </div>
      {/each}
      <button
        type="button"
        class="add"
        onclick={() => known.push({ name: `Author ${String.fromCharCode(65 + known.length)}`, text: "" })}
        >Add author</button
      >
      {#if candidates}
        <Attribution
          {candidates}
          texts={shown.map((e) => ({ label: e.name, slot: e.slot, text: e.text }))}
        />
      {:else}
        <p class="notice">Needs two differently named authors with two or more known texts each.</p>
      {/if}
    </section>

    <Flags texts={shown.map((e) => ({ label: e.name, values: e.m.values }))} />
  {/if}
</main>

<style>
  main {
    max-width: var(--measure);
    margin: 0 auto;
    padding: var(--space-6) var(--space-4);
    display: grid;
    grid-template-columns: minmax(0, 1fr);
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
  caption,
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
  select,
  input,
  button {
    font: inherit;
    color: var(--color-text);
    background: var(--color-surface);
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-md);
  }

  textarea {
    padding: var(--space-3);
    resize: vertical;
  }

  input {
    flex: 1;
    padding: var(--space-1) var(--space-2);
    font-weight: var(--weight-bold);
  }

  button {
    padding: var(--space-1) var(--space-3);
    cursor: pointer;
  }

  button.quiet {
    color: var(--color-text-muted);
  }

  .add {
    justify-self: start;
  }

  .file {
    font-size: var(--text-sm);
    font-weight: var(--weight-normal);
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
    width: 1px;
    height: 1px;
  }

  .notice {
    padding: var(--space-3) var(--space-4);
    background: var(--color-surface);
    border: var(--border-width) solid var(--color-border);
    border-left: var(--chart-stroke) solid var(--color-accent);
    border-radius: var(--radius-sm);
  }


  .entry {
    display: grid;
    gap: var(--space-2);
  }

  .entry-head {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  .key {
    width: var(--space-5);
    border-top: var(--chart-stroke) solid var(--c);
  }

  caption {
    text-align: left;
    color: var(--color-text-muted);
    padding-bottom: var(--space-2);
  }

  select {
    padding: var(--space-1) var(--space-2);
    font-weight: var(--weight-normal);
    margin-left: var(--space-2);
  }

  textarea:focus-visible,
  select:focus-visible,
  input:focus-visible,
  button:focus-visible {
    outline: var(--chart-stroke) solid var(--color-accent);
    outline-offset: var(--border-width);
  }


  section {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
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
