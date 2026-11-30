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

  // The one editor shows whichever text or author is selected.
  type Selection = { kind: "text" | "author"; i: number };
  let sel = $state<Selection>({ kind: "text", i: 0 });
  const current = $derived(sel.kind === "text" ? entries[sel.i] : known[sel.i]);

  function add() {
    const slot = SLOTS.find((n) => !entries.some((e) => e.slot === n))!;
    entries.push({ slot, name: `Text ${slot}`, text: "" });
    sel = { kind: "text", i: entries.length - 1 };
  }

  function addAuthor() {
    known.push({ name: `Author ${String.fromCharCode(65 + known.length)}`, text: "" });
    sel = { kind: "author", i: known.length - 1 };
  }

  function remove() {
    (sel.kind === "text" ? entries : known).splice(sel.i, 1);
    sel = { kind: "text", i: 0 };
  }

  // A text takes one file, named after it if it still has its default name; an author collects
  // every file as another known text.
  async function load(files: FileList | null | undefined) {
    if (!files?.length) return;
    if (sel.kind === "text") {
      const e = entries[sel.i];
      e.text = await files[0].text();
      if (/^Text \d+$/.test(e.name)) e.name = files[0].name.replace(/\.txt$/i, "");
    } else {
      const k = known[sel.i];
      for (const f of files) k.text += `${k.text.trim() ? "\n\n" : ""}--- ${f.name}\n\n${await f.text()}`;
    }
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
    Paste texts to see their style against a reference corpus. Everything runs in this page; nothing
    is sent or saved.
  </p>

  <section class="inputs" aria-label="Inputs">
    <div class="group" role="group" aria-label="Texts">
      <span class="group-label">Texts</span>
      {#each measured as e, i (e.slot)}
        <button
          type="button"
          class="chip"
          aria-pressed={sel.kind === "text" && sel.i === i}
          onclick={() => (sel = { kind: "text", i })}
        >
          <span class="key" style:--c="var(--series-{e.slot})"></span>{e.name}
          <span class="meta" class:warn={e.m.words < MIN_WORDS}>
            {#if e.m.words < MIN_WORDS}needs 100 words{:else}{e.m.words.toLocaleString()} words{#if e.m.words < CONFIDENT_WORDS},
                low confidence{/if}{/if}
          </span>
        </button>
      {/each}
      {#if entries.length < SLOTS.length}
        <button type="button" class="chip add" onclick={add}>+ Text</button>
      {/if}
    </div>
    <div class="group" role="group" aria-label="Known authors">
      <span class="group-label">Known authors <span class="meta">optional</span></span>
      {#each known as k, i (i)}
        {@const n = knownTexts[i].length}
        <button
          type="button"
          class="chip"
          aria-pressed={sel.kind === "author" && sel.i === i}
          onclick={() => (sel = { kind: "author", i })}
        >
          {k.name}
          <span class="meta" class:warn={n === 1}>{n < 2 && n ? "needs 2 texts" : `${n} texts`}</span>
        </button>
      {/each}
      <button type="button" class="chip add" onclick={addAuthor}>+ Author</button>
    </div>

    <div
      class="editor"
      role="group"
      aria-label="Edit {current.name}"
      ondragover={(ev) => ev.preventDefault()}
      ondrop={(ev) => {
        ev.preventDefault();
        load(ev.dataTransfer?.files);
      }}
    >
      <div class="entry-head">
        {#if sel.kind === "text"}
          <span class="key" style:--c="var(--series-{entries[sel.i].slot})"></span>
        {/if}
        <input aria-label="Name" bind:value={current.name} autocomplete="off" />
        <label class="file">
          {sel.kind === "text" ? "Load file" : "Add files"}
          <input
            type="file"
            accept=".txt,text/plain"
            multiple={sel.kind === "author"}
            onchange={async (ev) => {
              const input = ev.currentTarget;
              await load(input.files);
              input.value = "";
            }}
          />
        </label>
        {#if (sel.kind === "text" ? entries : known).length > (sel.kind === "text" ? 1 : 2)}
          <button type="button" class="quiet" onclick={remove}>Remove</button>
        {/if}
      </div>
      <textarea
        aria-label="{current.name} text"
        bind:value={current.text}
        rows="8"
        spellcheck="false"
        autocomplete="off"
        placeholder={sel.kind === "text"
          ? "Paste a text of 100 words or more, or drop a .txt file here."
          : "Paste two or more known texts by this author, each starting with a line like\n--- Title\nor drop .txt files here."}
      ></textarea>
    </div>
    {#if !candidates && knownTexts.some((t) => t.length)}
      <p class="count">Attribution needs two differently named authors with two or more texts each.</p>
    {/if}
  </section>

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
      <Radar
        axes={AXES.map((id) => FEATURE_LABELS[id])}
        {series}
        {overlay}
        overlayLabel={overlayType ? SOURCE_LABELS[overlayType] : undefined}
      />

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

    {#if shown.length > 1}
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
    {/if}
      </details>
    </section>

    {#if candidates}
    <section aria-labelledby="attribution-title">
      <h2 id="attribution-title">Attribution</h2>
        <Attribution
          {candidates}
          texts={shown.map((e) => ({ label: e.name, slot: e.slot, text: e.text }))}
        />
    </section>
    {/if}

    <Flags texts={shown.map((e) => ({ label: e.name, slot: e.slot, values: e.m.values }))} />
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




  .inputs {
    display: grid;
    gap: var(--space-3);
  }

  .group {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .group-label {
    flex-basis: 100%;
    font-size: var(--text-sm);
    font-weight: var(--weight-bold);
  }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--text-sm);
    border-radius: var(--radius-lg);
  }

  .chip[aria-pressed="true"] {
    border-color: var(--color-accent);
    box-shadow: inset 0 0 0 var(--border-width) var(--color-accent);
  }

  .chip.add {
    color: var(--color-text-muted);
    border-style: dashed;
  }

  .meta {
    font-size: var(--text-xs);
    font-weight: var(--weight-normal);
    color: var(--color-text-muted);
  }

  .meta.warn {
    color: var(--color-danger);
  }

  .editor {
    display: grid;
    gap: var(--space-2);
    padding: var(--space-3);
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-md);
  }

  .entry-head {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  .key {
    flex: none;
    width: var(--space-4);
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
