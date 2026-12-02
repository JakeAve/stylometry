<script lang="ts">
  import { tick } from "svelte";
  import { CAP } from "../entries";
  import { AUTHOR_WORDS, CONFIDENT_WORDS, MIN_WORDS, type ProjectState } from "../project.svelte";
  import AuthorPicker from "../ui/AuthorPicker.svelte";
  import Swatch from "../ui/Swatch.svelte";
  import ColorPicker from "../ui/ColorPicker.svelte";
  import Switch from "../ui/Switch.svelte";

  // Author › work › text. The box on the left selects; the switch on the right takes texts in or
  // out of the analysis. A work of one text, or an author's only work, shows no work row.
  let { p }: { p: ProjectState } = $props();

  type Row = ProjectState["groups"][number]["works"][number]["rows"][number];
  const COLUMNS = [
    ["radar", "Radar"],
    ["name", "Name"],
  ] as const;

  const shownRows = $derived(
    p.groups.flatMap((g) => g.works.flatMap((w) => w.rows)).filter((r) => p.inView(r.s)),
  );
  // The text whose author cell is being edited.
  let editing = $state<number | null>(null);
  // Its list opens upward in the lower half of the scrolling list, so the list doesn't clip it.
  let editUp = $state(false);
  // A pasted text opens its author cell for typing.
  let list = $state<HTMLElement>();
  $effect(() => {
    const id = p.editAuthorId;
    if (id === null || !list) return;
    p.editAuthorId = null;
    void tick().then(() => {
      const row = list?.querySelector(`tr[data-id="${id}"]`);
      if (!row || !list) return;
      const box = list.getBoundingClientRect();
      editUp = row.getBoundingClientRect().top > box.top + box.height / 2;
      editing = id;
    });
  });
  // The latest add, tinted until the next change.
  const fresh = $derived(new Set(p.fresh));
  const freshIn = (rows: Row[]) => rows.filter((r) => fresh.has(r.s.id)).length;

  const switchOf = (rows: Row[]) => {
    const n = rows.filter((r) => r.s.on).length;
    return n === rows.length ? true : n ? ("mixed" as const) : false;
  };
  const idsOf = (rows: Row[]) => rows.map((r) => r.s.id);
  const pickOf = (rows: Row[]) => {
    const n = rows.filter((r) => p.isPicked(r.s.id)).length;
    return { all: n > 0 && n === rows.length, some: n > 0 && n < rows.length };
  };
  const wordsOf = (rows: Row[], onOnly = false) =>
    rows.reduce((t, r) => t + (!onOnly || r.s.on ? r.e.m.words : 0), 0);
  const plural = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? "" : "s"}`;
  const ariaSort = (key: string) =>
    p.sort?.key === key ? (p.sort.dir === 1 ? "ascending" : "descending") : undefined;
</script>

{#snippet sortHeader(key: "radar" | "name" | "words", label: string)}
  <th scope="col" aria-sort={ariaSort(key)}>
    <button type="button" class="link sort" onclick={() => p.sortBy(key)}>
      {label}<span class="arrow" aria-hidden="true"
        >{p.sort?.key === key ? (p.sort.dir === 1 ? "▲" : "▼") : ""}</span
      >
    </button>
  </th>
{/snippet}

{#snippet chevron(key: string, label: string)}
  <button
    type="button"
    class="link chevron"
    aria-expanded={p.isOpen(key)}
    aria-label="{p.isOpen(key) ? 'Collapse' : 'Expand'} {label}"
    onclick={(ev) => {
      ev.stopPropagation();
      p.toggleOpen(key);
    }}>{p.isOpen(key) ? "▾" : "▸"}</button
  >
{/snippet}

{#snippet selectBox(rows: Row[], label: string)}
  {@const k = pickOf(rows)}
  <input
    type="checkbox"
    aria-label="Select {label}"
    checked={k.all}
    indeterminate={k.some}
    onclick={(ev) => ev.stopPropagation()}
    onchange={(ev) => p.pickMany(idsOf(rows), ev.currentTarget.checked)}
  />
{/snippet}

{#snippet textRow(r: Row, nested: boolean)}
  {@const { e, s } = r}
  {@const plotted = p.slotOf(`s:${e.id}`) > 0}
  {@const author = s.author.trim()}
  <tr
    class="text"
    class:selected={e.id === p.selId}
    class:picked={p.isPicked(e.id)}
    class:off={!s.on}
    class:new={fresh.has(e.id)}
    data-id={e.id}
    onclick={(ev) => {
      p.selId = e.id;
      // Focus moves to the row, so Space and ⌘A act on the list.
      if (!(ev.target as Element).closest("input, button"))
        ev.currentTarget.querySelector<HTMLElement>("th button")?.focus({ preventScroll: true });
    }}
    ondblclick={(ev) => {
      if (!(ev.target as Element).closest("input, button:not(.link)")) p.openDrawer(e.id);
    }}
  >
    <td class="box">
      <input
        type="checkbox"
        aria-label="Select {e.name}"
        checked={p.isPicked(e.id)}
        onclick={(ev) => {
          ev.stopPropagation();
          p.pick(e.id, ev.shiftKey ? "range" : "toggle");
          ev.currentTarget.checked = p.isPicked(e.id);
        }}
      />
    </td>
    <td class="plot-cell">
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
        <span class="key" style:--c={p.swatch(e) ?? "transparent"}></span>
      </button>
    </td>
    <th scope="row" class="name" class:nested>
      <button
        type="button"
        class="link"
        aria-pressed={e.id === p.selId}
        onkeydown={(ev) => {
          if (ev.key === "Enter") {
            ev.preventDefault();
            p.openDrawer(e.id);
          } else if (ev.key === " ") {
            ev.preventDefault();
            p.selId = e.id;
            p.pick(e.id, "toggle");
          }
        }}>{e.name}</button
      >{#if !s.on}<span class="meta"> · set aside</span>{/if}
    </th>
    <td class="author">
      <!-- The button keeps the cell's size while the picker floats over it, so nothing moves. -->
      <button
        type="button"
        class="link cell"
        class:hidden={editing === e.id}
        aria-label="Author of {e.name}: {author || 'none'}. Change"
        onclick={(ev) => {
          ev.stopPropagation();
          const list = ev.currentTarget.closest(".list")!.getBoundingClientRect();
          editUp = ev.currentTarget.getBoundingClientRect().top > list.top + list.height / 2;
          editing = e.id;
        }}>{author || "—"}</button
      >
      {#if editing === e.id}
        <span class="float">
          <AuthorPicker
            authors={p.authors}
            value={author}
            autofocus
            up={editUp}
            onpick={(a) => {
              editing = null;
              p.relabel([e.id], a);
            }}
            oncancel={() => (editing = null)}
          />
        </span>
      {/if}
    </td>
    <td class="words" class:warn={e.m.words < MIN_WORDS && !author}>
      {e.m.words.toLocaleString()}{#if !author && e.m.words < MIN_WORDS}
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
    </td>
    <td class="switch-cell">
      <Switch checked={s.on} label="Analyse {e.name}" onchange={(on) => p.setOn([e.id], on)} />
    </td>
  </tr>
{/snippet}

<div class="scroll list" bind:this={list}>
  <table class="samples">
    <caption>
      Switch a text off to set it aside: it keeps its author and stays here, but no analysis uses it.
      Up to {CAP} texts or authors go on the radar. Give a text an author to use it as a known text
      for comparison and attribution. Select texts to give them an author, set them aside or remove
      them together.
    </caption>
    <thead>
      <tr>
        <th scope="col" class="box">
          {@render selectBox(shownRows, "all")}
        </th>
        {#each COLUMNS as [key, label] (key)}{@render sortHeader(key, label)}{/each}
        <th scope="col">Author</th>
        {@render sortHeader("words", "Words")}
        <th scope="col" aria-label="Actions"></th>
        <th scope="col" class="switch-cell">Analyse</th>
      </tr>
    </thead>
    {#each p.groups as g (g.author)}
      {@const all = g.works.flatMap((w) => w.rows)}
      {@const shown = all.filter((r) => p.inView(r.s))}
      {@const label = g.author || "No author"}
      {@const on = all.filter((r) => r.s.on).length}
      {@const st = switchOf(all)}
      {#if shown.length}
        <tbody>
          <tr
            class="author"
            class:off={st === false}
            onclick={() => p.toggleOpen(`a:${g.author}`)}
          >
            <td class="box">{@render selectBox(shown, `all by ${label}`)}</td>
            <th scope="rowgroup" colspan="3">
              <span class="group-name">
                {@render chevron(`a:${g.author}`, label)}
                {#if g.author}
                  <ColorPicker
                    color={p.colorOf(g.author)}
                    label={g.author}
                    current={p.seriesOf(g.author)}
                    holders={p.holders}
                    picked={p.colors[g.author] !== undefined}
                    onpick={(i) => p.pickColor(g.author, i)}
                    onreset={p.colorsPicked ? p.resetColors : undefined}
                  />
                  <input
                    class="rename"
                    value={g.author}
                    aria-label="Rename {g.author}"
                    size={Math.max(4, g.author.length + 2)}
                    autocomplete="off"
                    onclick={(ev) => ev.stopPropagation()}
                    onkeydown={(ev) => {
                      if (ev.key === "Enter") ev.currentTarget.blur();
                      else if (ev.key === "Escape") {
                        ev.preventDefault();
                        ev.currentTarget.value = g.author;
                        ev.currentTarget.blur();
                      }
                    }}
                    onchange={(ev) => {
                      const to = ev.currentTarget.value.trim();
                      if (to) p.renameAuthor(g.author, to);
                      else ev.currentTarget.value = g.author;
                    }}
                  />
                {:else}
                  <Swatch hollow />
                  <span>No author</span>
                  <span class="tag">under test</span>
                {/if}
                {#if freshIn(all)}<span class="tag new">+{freshIn(all).toLocaleString()}</span>{/if}
                <span class="meta">
                  · {plural(g.works.length, "work")} ·
                  {on === 0
                    ? `${plural(all.length, "text")}, all set aside`
                    : `${on.toLocaleString()} of ${plural(all.length, "text")} analysed`}
                </span>
              </span>
            </th>
            <td class="words">
              {wordsOf(all).toLocaleString()}{#if g.author && on && wordsOf(all, true) < AUTHOR_WORDS}
                <span class="unit"
                  >{wordsOf(all, true).toLocaleString()} analysed of ~{AUTHOR_WORDS.toLocaleString()}</span
                >{/if}
            </td>
            <td></td>
            <td class="switch-cell">
              <Switch
                checked={st}
                label="Analyse all by {label}"
                onchange={(v) => p.setOn(idsOf(all), v)}
              />
            </td>
          </tr>
          {#if p.isOpen(`a:${g.author}`)}
            {#each g.works as w (w.work)}
              {@const rows = w.rows.filter((r) => p.inView(r.s))}
              {#if w.rows.length < 2 || g.works.length < 2}
                {#each rows as r (r.e.id)}{@render textRow(r, false)}{/each}
              {:else if rows.length}
                {@const wkey = `w:${g.author}/${w.work}`}
                {@const ws = switchOf(w.rows)}
                {@const won = w.rows.filter((r) => r.s.on).length}
                <tr
                  class="work"
                  class:off={ws === false}
                  class:new={freshIn(w.rows)}
                  onclick={() => p.toggleOpen(wkey)}
                >
                  <td class="box">{@render selectBox(rows, w.work)}</td>
                  <th scope="row" colspan="3">
                    <span class="group-name nested">
                      {@render chevron(wkey, w.work)}
                      <span>{w.work}</span>
                      {#if freshIn(w.rows)}<span class="tag new">new</span>{/if}
                      <span class="meta">
                        · {plural(w.rows.length, "text")}{won === 0
                          ? " · set aside"
                          : won < w.rows.length
                            ? ` · ${won} analysed`
                            : ""}
                      </span>
                    </span>
                  </th>
                  <td class="words">{wordsOf(w.rows).toLocaleString()}</td>
                  <td></td>
                  <td class="switch-cell">
                    <Switch
                      checked={ws}
                      label="Analyse {w.work}"
                      onchange={(v) => p.setOn(idsOf(w.rows), v)}
                    />
                  </td>
                </tr>
                {#if p.isOpen(wkey)}
                  {#each rows as r (r.e.id)}{@render textRow(r, true)}{/each}
                {/if}
              {/if}
            {/each}
          {/if}
        </tbody>
      {/if}
    {/each}
    {#if !shownRows.length && p.samples.length}
      <tbody>
        <tr>
          <td colspan="7" class="empty">
            {p.view === "off" ? "No texts are set aside." : "No texts are analysed."}
          </td>
        </tr>
      </tbody>
    {/if}
  </table>
</div>

<style>
  .list {
    max-height: var(--list-max-height);
    overflow-y: auto;
    border-bottom: var(--border-width) solid var(--color-border);
  }

  .samples td {
    font-family: var(--font-mono);
  }

  tbody :is(td, th) {
    vertical-align: middle;
  }

  .samples thead th {
    position: sticky;
    top: 0;
    z-index: 1;
    background: var(--color-bg);
  }

  tbody {
    user-select: none; /* shift-click would select the text between the two rows */
  }

  tr.text {
    cursor: pointer;
  }

  tr.author,
  tr.work {
    cursor: pointer;
    background: var(--color-surface);
  }

  tr.author th,
  tr.work th {
    text-align: left;
  }

  tr.author th {
    font-weight: var(--weight-bold);
  }

  .group-name {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
  }

  .nested {
    padding-inline-start: var(--space-5);
  }

  th.name.nested {
    padding-inline-start: calc(var(--space-3) + var(--space-5));
  }

  .chevron {
    display: inline-block;
    inline-size: 1.25em;
    color: var(--color-text-muted);
  }

  .rename {
    padding: 0 var(--space-1);
    font-weight: var(--weight-bold);
    background: none;
    border-color: transparent;
  }

  .rename:hover {
    border-color: var(--color-border);
  }

  .meta {
    font-size: var(--text-xs);
    font-weight: var(--weight-normal);
    color: var(--color-text-muted);
  }

  .tag {
    padding: 0 var(--space-2);
    font-size: var(--text-xs);
    font-weight: var(--weight-normal);
    color: var(--color-text-muted);
    background: var(--color-bg);
    border-radius: var(--radius-lg);
  }

  tr.new {
    background: var(--color-new-bg);
  }

  .tag.new {
    font-weight: var(--weight-bold);
    color: var(--color-new);
    background: var(--color-new-bg);
  }

  tr.picked {
    background: color-mix(in oklab, var(--color-accent) 10%, transparent);
  }

  tr.selected {
    box-shadow: inset var(--chart-stroke) 0 0 var(--color-accent);
  }

  tr.selected:not(.picked) {
    background: var(--color-surface);
  }

  tr.off th,
  tr.off .author,
  tr.off .words,
  tr.off .rename {
    color: var(--color-text-muted);
  }

  tr.off :global(.swatch) {
    opacity: 0.5;
  }

  .box,
  .plot-cell,
  thead th:nth-child(2) {
    width: 1%;
    text-align: center;
  }

  .samples .author {
    text-align: left;
    font-family: inherit;
  }

  .cell {
    color: inherit;
  }

  .cell.hidden {
    visibility: hidden;
  }

  td.author {
    position: relative;
  }

  .float {
    position: absolute;
    inset-inline-start: var(--space-2);
    inset-block-start: 50%;
    translate: 0 -50%;
    z-index: var(--z-dropdown);
  }

  .row-actions {
    width: 1%;
    white-space: nowrap;
    text-align: right;
  }

  .samples .row-actions {
    font-family: inherit;
  }

  .row-actions button {
    font-size: var(--text-sm);
    padding: var(--space-1) var(--space-2);
  }

  .switch-cell {
    width: 1%;
    white-space: nowrap;
    text-align: right;
  }

  .samples th.name,
  thead th:nth-child(3),
  thead th:nth-child(4) {
    text-align: left;
  }

  input[type="checkbox"] {
    accent-color: var(--color-accent);
  }

  .samples .empty {
    text-align: left;
    font-family: inherit;
    color: var(--color-text-muted);
  }

  .words.warn {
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
</style>
