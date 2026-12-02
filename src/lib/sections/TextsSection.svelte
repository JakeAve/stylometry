<script lang="ts">
  import { CAP } from "../entries";
  import ConfirmButton from "../ui/ConfirmButton.svelte";
  import { AUTHOR_WORDS, CONFIDENT_WORDS, MIN_WORDS, type ProjectState } from "../project.svelte";

  let { p }: { p: ProjectState } = $props();

  const COLUMNS = [
    ["radar", "Radar"],
    ["name", "Name"],
    ["words", "Words"],
  ] as const;
</script>

<section id="texts" aria-labelledby="texts-title" inert={p.taken}>
  <h2 id="texts-title">Texts</h2>
  <div class="scroll list">
    <table class="samples">
      <caption>
        Tick the texts to analyse; up to {CAP} go on the radar. Give a text an author to use it as a known
        text for comparison and attribution. Edit a text to change its name, author or words.
      </caption>
      <thead>
        <tr>
          <th scope="col">
            <label class="analyse">
              <input
              type="checkbox"
              aria-label="Analyse all"
              checked={p.samples.length > 0 && p.samples.every((s) => s.on)}
              indeterminate={p.samples.some((s) => s.on) && !p.samples.every((s) => s.on)}
              onchange={(ev) =>
                p.setOn(
                  p.samples.map((s) => s.id),
                  ev.currentTarget.checked,
                )}
            />Analyse
            </label>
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
          <th scope="col" aria-label="Actions"></th>
        </tr>
      </thead>
      {#each p.groups.map((g) => ({ author: g.author, rows: g.works.flatMap((w) => w.rows) })) as g (g.author)}
        {@const n = g.rows.filter((r) => r.s.on).length}
        {@const label = g.author || "unknown"}
        {@const words = g.rows.reduce((t, r) => t + (r.s.on ? r.e.m.words : 0), 0)}
        <tbody>
          {#if true}
            <tr class="group">
              <td>
                <input
                  type="checkbox"
                  aria-label="Analyse all by {label}"
                  checked={n === g.rows.length}
                  indeterminate={n > 0 && n < g.rows.length}
                  onchange={(ev) =>
                    p.setOn(
                      g.rows.map((r) => r.s.id),
                      ev.currentTarget.checked,
                    )}
                />
              </td>
              <th scope="rowgroup" colspan="5">
                <button
                  type="button"
                  class="link"
                  aria-expanded={p.isOpen(`a:${g.author}`)}
                  onclick={() => p.toggleOpen(`a:${g.author}`)}
                >
                  <span class="arrow" aria-hidden="true">{p.isOpen(`a:${g.author}`) ? "▾" : "▸"}</span>{label}
                </button>
                <span class="unit">
                  {n} of {g.rows.length} analysed · {g.author
                    ? `${words.toLocaleString()} of ~${AUTHOR_WORDS.toLocaleString()}`
                    : words.toLocaleString()} words
                </span>
              </th>
            </tr>
          {/if}
          {#each p.isOpen(`a:${g.author}`) ? g.rows : [] as { e, s } (e.id)}
            {@const plotted = p.slotOf(`s:${e.id}`) > 0}
            {@const swatch = p.swatch(e)}
            <tr class:selected={e.id === p.selId} class:off={!s.on} onclick={() => (p.selId = e.id)}
              ondblclick={(ev) => {
                if (!(ev.target as Element).closest("input, button:not(.link)")) p.openDrawer(e.id);
              }}
            >
              <td>
                <input
                  type="checkbox"
                  aria-label="Analyse {e.name}"
                  checked={s.on}
                  onclick={(ev) => {
                    ev.stopPropagation();
                    p.setOn([e.id], ev.currentTarget.checked);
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
                  <span class="key" style:--c={swatch ?? "transparent"}></span>
                </button>
              </td>
              <th scope="row">
                <button
                  type="button"
                  class="link"
                  aria-pressed={e.id === p.selId}
                  onkeydown={(ev) => {
                    if (ev.key !== "Enter") return;
                    ev.preventDefault();
                    p.openDrawer(e.id);
                  }}>{e.name}</button
                >
              </th>
              <td class="author">{e.author.trim() || "unknown"}</td>
              <td class="words" class:warn={e.m.words < MIN_WORDS && !e.author.trim()}>
                {e.m.words.toLocaleString()}{#if !e.author.trim() && e.m.words < MIN_WORDS}
                  <span class="unit">needs {MIN_WORDS}</span>{:else if e.m.words < CONFIDENT_WORDS && e.m.words}
                  <span class="unit">low confidence</span>{/if}
              </td>
              <td class="row-actions">
                <button
                  type="button"
                  class="quiet"
                  aria-label="Edit {e.name}"
                  onclick={(ev) => {
                    ev.stopPropagation();
                    p.openDrawer(e.id);
                  }}>Edit</button
                >
                <ConfirmButton
                  label="Remove"
                  confirm="Remove for good"
                  name={e.name}
                  onconfirm={() => p.remove(e.id)}
                />
              </td>
            </tr>
          {/each}
        </tbody>
      {/each}
    </table>
  </div>
  <div class="actions">
    <button type="button" class="add" onclick={() => p.openDrawer(null)}>+ Sample</button>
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

  .analyse {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    white-space: nowrap;
  }

  .samples .row-actions {
    width: 1%;
    white-space: nowrap;
    text-align: right;
    font-family: inherit;
  }

  .row-actions :global(button) {
    font-size: var(--text-sm);
    padding: var(--space-1) var(--space-2);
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
