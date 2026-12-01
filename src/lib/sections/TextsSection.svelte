<script lang="ts">
  import { CAP } from "../entries";
  import { CONFIDENT_WORDS, MIN_WORDS, type ProjectState } from "../project.svelte";

  let { p }: { p: ProjectState } = $props();

  const COLUMNS = [
    ["radar", "Radar"],
    ["name", "Name"],
    ["author", "Author"],
    ["words", "Words"],
  ] as const;
</script>

<section id="texts" aria-labelledby="texts-title" inert={p.taken}>
  <h2 id="texts-title">Texts</h2>
  <div class="scroll list">
    <table class="samples">
      <caption>
        Tick the texts to analyse; up to {CAP} go on the radar. Give a text an author to use it as a known
        text for comparison and attribution.
      </caption>
      <thead>
        <tr>
          <th scope="col">
            <input
              type="checkbox"
              aria-label="Analyse all"
              checked={p.samples.length > 0 && p.samples.every((s) => s.on)}
              indeterminate={p.samples.some((s) => s.on) && !p.samples.every((s) => s.on)}
              onchange={(ev) => {
                const on = ev.currentTarget.checked;
                for (const s of p.samples) s.on = on;
              }}
            />
          </th>
          {#each COLUMNS as [key, label] (key)}
            <th
              scope="col"
              aria-sort={p.sort?.key === key
                ? p.sort.dir === 1
                  ? "ascending"
                  : "descending"
                : undefined}
            >
              <button type="button" class="link sort" onclick={() => p.sortBy(key)}>
                {label}<span class="arrow" aria-hidden="true"
                  >{p.sort?.key === key ? (p.sort.dir === 1 ? "▲" : "▼") : ""}</span
                >
              </button>
            </th>
          {/each}
        </tr>
      </thead>
      {#each p.groups as g (g.author)}
        {@const n = g.rows.filter((r) => r.e.on).length}
        {@const label = g.author || "unknown"}
        <tbody>
          {#if p.groups.length > 1}
            <tr class="group">
              <td>
                <input
                  type="checkbox"
                  aria-label="Analyse all by {label}"
                  checked={n === g.rows.length}
                  indeterminate={n > 0 && n < g.rows.length}
                  onchange={(ev) => {
                    const on = ev.currentTarget.checked;
                    for (const r of g.rows) r.s.on = on;
                  }}
                />
              </td>
              <th scope="rowgroup" colspan="4">
                <button
                  type="button"
                  class="link"
                  aria-expanded={p.isOpen(g)}
                  onclick={() => p.toggleGroup(g.author)}
                >
                  <span class="arrow" aria-hidden="true">{p.isOpen(g) ? "▾" : "▸"}</span>{label}
                </button>
                <span class="unit">
                  {n} of {g.rows.length} analysed · {g.rows
                    .reduce((t, r) => t + r.e.m.words, 0)
                    .toLocaleString()} words
                </span>
              </th>
            </tr>
          {/if}
          {#each p.isOpen(g) ? g.rows : [] as { e } (e.id)}
            {@const plotted = p.slotOf(`s:${e.id}`) > 0}
            {@const slot = p.swatch(e)}
            <tr class:selected={e.id === p.selId} class:off={!e.on} onclick={() => (p.selId = e.id)}>
              <td>
                <input
                  type="checkbox"
                  aria-label="Analyse {e.name}"
                  checked={e.on}
                  onclick={(ev) => {
                    ev.stopPropagation();
                    p.tick(e.id, ev.currentTarget.checked, ev.shiftKey);
                  }}
                />
              </td>
              <td>
                <button
                  type="button"
                  class="plot"
                  aria-label="Plot {e.name} on the radar"
                  aria-pressed={plotted}
                  disabled={!plotted && (!e.on || e.m.words < MIN_WORDS || p.entries.length >= CAP)}
                  title={!plotted && p.entries.length >= CAP ? `The radar holds ${CAP}` : undefined}
                  onclick={(ev) => {
                    ev.stopPropagation();
                    p.togglePlot(`s:${e.id}`);
                  }}
                >
                  <span class="key" style:--c={slot ? `var(--series-${slot})` : "transparent"}></span>
                </button>
              </td>
              <th scope="row">
                <button type="button" class="link" aria-pressed={e.id === p.selId}>{e.name}</button>
              </th>
              <td class="author">{e.author.trim() || "unknown"}</td>
              <td class="words" class:warn={e.m.words < MIN_WORDS && !e.author.trim()}>
                {e.m.words.toLocaleString()}{#if !e.author.trim() && e.m.words < MIN_WORDS}
                  <span class="unit">needs {MIN_WORDS}</span>{:else if e.m.words < CONFIDENT_WORDS && e.m.words}
                  <span class="unit">low confidence</span>{/if}
              </td>
            </tr>
          {/each}
        </tbody>
      {/each}
    </table>
  </div>
  <div class="actions">
    <button type="button" class="add" onclick={() => p.add()}>+ Sample</button>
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
    <span class="count">
      {p.samples.filter((s) => s.on).length} of {p.samples.length} analysed · {p.shown.length} on the
      radar
    </span>
  </div>

  {#if p.current}
    {@const current = p.current}
    <div
      class="editor"
      role="group"
      aria-label="Edit {current.name}"
      ondragover={(ev) => ev.preventDefault()}
      ondrop={(ev) => {
        ev.preventDefault();
        void p.load(ev.dataTransfer?.files);
      }}
    >
      <div class="entry-head">
        {#if p.swatch(current)}<span class="key" style:--c="var(--series-{p.swatch(current)})"
          ></span>{/if}
        <input class="entry-name" aria-label="Name" bind:value={current.name} autocomplete="off" />
        <input
          class="entry-name author-input"
          aria-label="Author"
          placeholder="Author (optional)"
          list="authors"
          bind:value={current.author}
          autocomplete="off"
        />
        <button type="button" class="quiet" onclick={() => p.remove(current.id)}>Remove</button>
      </div>
      <textarea
        aria-label="{current.name} text"
        bind:value={current.text}
        rows="8"
        spellcheck="false"
        autocomplete="off"
        placeholder="Paste a text of 100 words or more, or drop .txt files here."
      ></textarea>
      <p class="count status" role="status">{p.analysing ? "Running analytics…" : ""}</p>
      {#if p.parts.length > 1}
        <p class="count">
          This holds {p.parts.length} texts marked with "---" lines.
          <button type="button" class="quiet" onclick={p.split}>Split into {p.parts.length} samples</button>
        </p>
      {/if}
    </div>
  {/if}
  <datalist id="authors">
    {#each p.authors as a (a)}<option value={a}></option>{/each}
  </datalist>
</section>

<style>
  section {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-3);
  }

  .count {
    color: var(--color-text-muted);
    font-size: var(--text-sm);
  }

  /* Holds its line while empty, so the message appearing doesn't shift the page. */
  .status {
    min-block-size: 1lh;
  }

  .entry-name {
    flex: 1;
    min-width: 0;
    font-weight: var(--weight-bold);
  }

  .author-input {
    font-weight: var(--weight-normal);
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

  .editor {
    display: grid;
    gap: var(--space-2);
    padding: var(--space-3);
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface);
  }

  .entry-head {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  .list {
    max-height: var(--list-max-height);
    overflow-y: auto;
    border-bottom: var(--border-width) solid var(--color-border);
  }

  .samples td {
    font-family: var(--font-mono);
  }

  .samples thead th {
    position: sticky;
    top: 0;
    z-index: 1;
    background: var(--color-bg);
  }

  .samples tbody tr {
    cursor: pointer;
  }

  .samples tr.group {
    cursor: default;
    background: var(--color-surface);
  }

  .samples tr.group th {
    text-align: left;
  }

  .samples tr.group button {
    font-weight: var(--weight-bold);
    color: var(--color-text);
  }

  .samples tr.group .arrow {
    display: inline-block;
    width: 1.25em;
  }

  .samples tr.group .unit {
    margin-left: var(--space-3);
  }

  .samples tbody {
    user-select: none; /* shift-click would select the text between the two rows */
  }

  .samples tr.selected {
    background: var(--color-surface);
    box-shadow: inset var(--chart-stroke) 0 0 var(--color-accent);
  }

  .samples tr.off th,
  .samples tr.off .author,
  .samples tr.off .words {
    color: var(--color-text-muted);
  }

  .samples td:first-child,
  .samples td:nth-child(2),
  .samples thead th:nth-child(-n + 2) {
    width: 1%;
    text-align: center;
  }

  .samples .author {
    text-align: left;
    font-family: inherit;
  }

  .samples th:nth-child(3),
  .samples thead th:nth-child(4) {
    text-align: left;
  }

  .samples input[type="checkbox"] {
    accent-color: var(--color-accent);
  }

  .samples .words.warn {
    color: var(--color-danger);
  }

  button.plot {
    display: inline-flex;
    align-items: center;
    padding: var(--space-2);
  }

  button.plot:disabled {
    cursor: not-allowed;
    opacity: 0.4;
  }

  button.plot[aria-pressed="false"] .key {
    border-top-style: dashed;
    border-top-color: var(--color-border);
  }

  button.sort {
    white-space: nowrap;
    color: inherit;
  }

  button.sort .arrow {
    display: inline-block;
    width: 1em;
    margin-left: var(--space-1);
    font-size: var(--text-xs);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .actions .count {
    margin-left: auto;
  }

  button.add {
    color: var(--color-text-muted);
    border-style: dashed;
    font-size: var(--text-sm);
  }
</style>
