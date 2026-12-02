<script lang="ts">
  import { fingerprint, planAdd, type Adding, type Found, type VoiceTo } from "../intake";
  import type { ProjectState, Review } from "../project.svelte";
  import AuthorPicker from "../ui/AuthorPicker.svelte";
  import Swatch from "../ui/Swatch.svelte";
  import SelectionBar from "./SelectionBar.svelte";

  // Dropped files before they are added: a row per file with the author read for it, fixed one
  // at a time with its picker or many at once with the selection bar. A file whose `--- Name`
  // lines name two or more voices lists each voice and where it goes.
  let { p, r }: { p: ProjectState; r: Review } = $props();

  // Past this many files, rows group by the author read for them, collapsed.
  const GROUP_FILES = 50;
  const FROM: Record<Found, string> = {
    markers: "--- Name lines",
    header: "header",
    folder: "folder",
    filename: "file name",
    none: "nothing found",
  };
  const plural = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? "" : "s"}`;

  const existing = $derived(new Set(p.samples.map((s) => fingerprint(s.text))));
  const items = $derived(p.reviewItems(r));
  const total = $derived(planAdd(items, existing).pieces.length);
  const gutenberg = $derived(
    new Set(
      r.collected
        .filter((c) => /START OF (?:THE|THIS) PROJECT GUTENBERG/i.test(c.text?.slice(0, 50_000) ?? ""))
        .map((c) => c.path),
    ),
  );
  const readFrom = (it: Adding) =>
    it.skipped ?? (it.found === "header" && gutenberg.has(it.file) ? "Gutenberg header" : FROM[it.found]);
  const nameOf = (path: string) => path.split("/").at(-1) ?? path;

  // Rows in display order, grouped by the author read for them once there are many.
  const groups = $derived.by(() => {
    if (items.length <= GROUP_FILES) return [{ key: "", rows: items }];
    const by = new Map<string, Adding[]>();
    for (const [i, it] of items.entries()) {
      const key = r.items[i].author;
      by.set(key, [...(by.get(key) ?? []), it]);
    }
    return [...by].map(([key, rows]) => ({ key: key || "No author found", rows }));
  });
  let opened = $state<Record<string, boolean>>({});
  const grouped = $derived(groups.length > 1 || items.length > GROUP_FILES);
  const isShown = (key: string) => !grouped || opened[key];
  // Selectable rows on screen; skipped files can't be selected.
  const shownFiles = $derived(
    groups.flatMap((g) => (isShown(g.key) ? g.rows : [])).flatMap((it) => (it.skipped ? [] : [it.file])),
  );

  let sel = $state<string[]>([]);
  let anchor = "";
  const picked = $derived(new Set(sel));
  const pick = (file: string, range: boolean) => {
    const a = shownFiles.indexOf(anchor);
    const b = shownFiles.indexOf(file);
    if (range && a >= 0 && b >= 0)
      sel = [...new Set([...sel, ...shownFiles.slice(Math.min(a, b), Math.max(a, b) + 1)])];
    else sel = picked.has(file) ? sel.filter((f) => f !== file) : [...sel, file];
    anchor = file;
  };
  const pickMany = (files: string[], on: boolean) =>
    (sel = on ? [...new Set([...sel, ...files])] : sel.filter((f) => !files.includes(f)));

  // One write for all the files changed.
  const setRows = (files: string[], patch: Review["rows"][string]) =>
    p.setReview({
      rows: { ...r.rows, ...Object.fromEntries(files.map((f) => [f, { ...r.rows[f], ...patch }])) },
    });
  const chosen = $derived(items.filter((it) => picked.has(it.file)));
  const selOn = $derived(chosen.some((it) => it.on));
  const selOut = $derived(chosen.length > 0 && chosen.every((it) => it.out));

  // The cell whose picker is open: `f:<file>` or `v:<voice>`.
  let editing = $state<string | null>(null);
  const noAuthor = $derived(
    items.filter((it) => planAdd([it], existing).pieces.some((x) => !x.author)).length,
  );

  const voiceRows = (it: Adding) =>
    it.voices.map((v) => {
      const ps = it.pieces.filter((x) => x.voice === v);
      return {
        v,
        texts: ps.length,
        words: ps.reduce((n, x) => n + x.words, 0),
        suggest: ps.find((x) => x.suggest)?.suggest,
      };
    });
  const setVoice = (v: string, to: VoiceTo) => {
    editing = null;
    p.setReview({ voices: { ...r.voices, [v]: to } });
  };

  let panel = $state<HTMLElement>();
  $effect(() => panel?.scrollIntoView({ block: "nearest" }));
</script>

{#snippet authorButton(author: string, unresolved: boolean, label: string)}
  <span class="who" class:ask={unresolved}>
    {#if author}<Swatch color={p.authors.includes(author) ? p.colorOf(author) : undefined} />{/if}
    {label}
    {#if author && !p.authors.includes(author)}<span class="tag">new</span>{/if}
  </span>
{/snippet}

{#snippet becomes(it: Adding)}
  {@const plan = planAdd([it], existing)}
  {@const works = new Set(plan.pieces.map((x) => x.work)).size}
  {#if it.skipped}skipped
  {:else if it.out}left out
  {:else if !plan.pieces.length}already here
  {:else}
    {works > 1 ? `${plural(works, "work")} · ` : ""}{plural(plan.pieces.length, "text")}{plan.dupes
      ? ` · ${plan.dupes} already here`
      : ""}{it.on ? "" : " · set aside"}
  {/if}
{/snippet}

{#snippet fileRow(it: Adding)}
  {@const read = r.items.find((x) => x.file === it.file)!}
  {@const unresolved = !it.author && r.rows[it.file]?.author === undefined}
  <tr class:picked={picked.has(it.file)} class:out={it.out || it.skipped}>
    <td class="box">
      <input
        type="checkbox"
        aria-label="Select {nameOf(it.file)}"
        disabled={!!it.skipped}
        checked={picked.has(it.file)}
        onclick={(ev) => {
          pick(it.file, ev.shiftKey);
          ev.currentTarget.checked = picked.has(it.file);
        }}
      />
    </td>
    <th scope="row" class="file" title={it.file}>
      {#if it.skipped || it.out}<s>{nameOf(it.file)}</s>{:else}{nameOf(it.file)}{/if}
    </th>
    <td class="work">{it.skipped ? "—" : it.work}</td>
    <td class="author">
      {#if !it.skipped}
        <span class="cell" class:hidden={editing === `f:${it.file}`}>
          {#if unresolved && read.suggest}
            <button
              type="button"
              class="link ask"
              title="Use {read.suggest}"
              onclick={() => setRows([it.file], { author: read.suggest })}>{read.suggest}?</button
            >
          {/if}
          <button
            type="button"
            class="link"
            aria-label="Author of {nameOf(it.file)}: {it.author || 'none'}. Change"
            onclick={() => (editing = `f:${it.file}`)}
            >{@render authorButton(
              it.author,
              unresolved && !read.suggest,
              it.author || (unresolved ? "No author found" : "No author"),
            )}
            ▾</button
          >
        </span>
        {#if editing === `f:${it.file}`}
          <span class="float">
            <AuthorPicker
              authors={p.authors}
              autofocus
              onpick={(a) => {
                editing = null;
                setRows([it.file], { author: a });
              }}
              oncancel={() => (editing = null)}
            />
          </span>
        {/if}
      {:else}—{/if}
    </td>
    <td class="from">{readFrom(it)}</td>
    <td class="num">{@render becomes(it)}</td>
  </tr>
  {#if it.voices.length > 1 && !it.skipped && !it.out}
    <tr class="voices">
      <td></td>
      <td colspan="5">
        <p class="hint">
          Its <code>--- Name 01</code> lines name {it.voices.length} voices. Match each to an author in this
          project, or keep it as a work by {it.author || "No author"}.
        </p>
        <table>
          <thead>
            <tr>
              <th scope="col">Name in the file</th>
              <th scope="col">Goes to</th>
              <th scope="col"></th>
              <th scope="col" class="num">Becomes</th>
            </tr>
          </thead>
          <tbody>
            {#each voiceRows(it) as { v, texts, words, suggest } (v)}
              {@const to = r.voices[v] ?? "work"}
              {@const key = `v:${v}`}
              <tr class:out={to === "out"}>
                <th scope="row"><code>{v}</code></th>
                <td class="author">
                  <span class="cell" class:hidden={editing === key}>
                    <button
                      type="button"
                      class="link"
                      aria-label="{v} goes to: change"
                      onclick={() => (editing = key)}
                    >
                      {#if typeof to === "object"}{@render authorButton(to.author, false, to.author || "No author")}
                      {:else if to === "work"}<span class="who muted">Work by {it.author || "No author"}</span>
                      {:else}<span class="who muted">Leave out</span>{/if}
                      ▾</button
                    >
                  </span>
                  {#if editing === key}
                    <span class="float">
                      <AuthorPicker
                        authors={p.authors}
                        autofocus
                        onpick={(a) => setVoice(v, { author: a })}
                        oncancel={() => (editing = null)}
                        extra={[
                          { label: `Work by ${it.author || "No author"}`, run: () => setVoice(v, "work") },
                          { label: "Leave out", run: () => setVoice(v, "out") },
                        ]}
                      />
                    </span>
                  {/if}
                </td>
                <td class="from">
                  {#if typeof to === "object"}
                    {to.author.toLowerCase() === v.toLowerCase() ? "Same name" : "Matched"}
                  {:else if to === "work" && suggest}
                    Close to <button
                      type="button"
                      class="link ask"
                      onclick={() => setVoice(v, { author: suggest })}>{suggest}?</button
                    >
                  {:else if to === "work"}A work in this file{:else}Left out{/if}
                </td>
                <td class="num">{plural(texts, "text")} · {words.toLocaleString()}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </td>
    </tr>
  {/if}
{/snippet}

<section class="review" aria-labelledby="review-title" bind:this={panel}>
  <div class="top">
    <h3 id="review-title">Adding {plural(r.items.length, "file")}</h3>
    <span class="hint">Click a box to select · ⇧-click a range · A sets the author</span>
  </div>
  {#if sel.length}
    <SelectionBar
      count={sel.length}
      authors={p.authors}
      onauthor={(a) => setRows(sel, { author: a })}
      actions={[
        { label: "No author", run: () => setRows(sel, { author: "" }) },
        { label: selOn ? "Set aside" : "Bring back", key: "s", run: () => setRows(sel, { on: !selOn }) },
        { label: selOut ? "Put back" : "Leave out", key: "Backspace", run: () => setRows(sel, { out: !selOut }) },
      ]}
      onclear={() => (sel = [])}
    />
  {/if}
  <div class="scroll">
    <table>
      <thead>
        <tr>
          <th scope="col" class="box">
            <input
              type="checkbox"
              aria-label="Select all files"
              checked={sel.length > 0 && sel.length === shownFiles.length}
              indeterminate={sel.length > 0 && sel.length < shownFiles.length}
              onchange={(ev) => pickMany(shownFiles, ev.currentTarget.checked)}
            />
          </th>
          <th scope="col">File</th>
          <th scope="col">Work</th>
          <th scope="col">Author</th>
          <th scope="col">Read from</th>
          <th scope="col" class="num">Becomes</th>
        </tr>
      </thead>
      {#each groups as g (g.key)}
        <tbody>
          {#if grouped}
            {@const files = g.rows.filter((it) => !it.skipped).map((it) => it.file)}
            {@const n = files.filter((f) => picked.has(f)).length}
            <tr class="group">
              <td class="box">
                <input
                  type="checkbox"
                  aria-label="Select all from {g.key}"
                  checked={n > 0 && n === files.length}
                  indeterminate={n > 0 && n < files.length}
                  onchange={(ev) => pickMany(files, ev.currentTarget.checked)}
                />
              </td>
              <th scope="rowgroup" colspan="5">
                <button
                  type="button"
                  class="link"
                  aria-expanded={!!opened[g.key]}
                  onclick={() => (opened = { ...opened, [g.key]: !opened[g.key] })}
                  >{opened[g.key] ? "▾" : "▸"} {g.key}</button
                >
                <span class="hint">· {plural(g.rows.length, "file")}</span>
              </th>
            </tr>
          {/if}
          {#if isShown(g.key)}
            {#each g.rows as it (it.file)}{@render fileRow(it)}{/each}
          {/if}
        </tbody>
      {/each}
    </table>
  </div>
  <div class="foot">
    <label>
      <input type="checkbox" checked={r.split} onchange={(ev) => p.setReviewSplit(ev.currentTarget.checked)} />
      Split long files into ~2,000-word texts
    </label>
    {#if r.items.some((it) => it.voices.length > 1)}
      <label>
        <input
          type="checkbox"
          checked={r.remember}
          onchange={(ev) => p.setReview({ remember: ev.currentTarget.checked })}
        />
        Remember these matches for this project
      </label>
    {/if}
    {#if noAuthor}
      <span class="warn">
        {plural(noAuthor, "file")}
        {noAuthor === 1 ? "has no author yet: it'll" : "have no author yet: they'll"} go in No author.
      </span>
    {/if}
    <span class="buttons">
      <button type="button" onclick={() => (p.review = null)}>Cancel</button>
      <button type="button" class="primary" disabled={!total} onclick={p.addReview}
        >Add {plural(total, "text")}</button
      >
    </span>
  </div>
</section>

<style>
  .review {
    display: grid;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
    background: var(--color-surface);
    border: var(--chart-stroke) solid var(--color-accent);
    border-radius: var(--radius-md);
    scroll-margin-top: var(--space-8);
  }

  .top {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-3);
  }

  h3 {
    margin: 0;
  }

  .hint {
    margin: 0;
    font-size: var(--text-xs);
    color: var(--color-text-muted);
  }

  .scroll {
    max-height: var(--list-max-height);
    overflow-y: auto;
  }

  table {
    font-size: var(--text-sm);
  }

  th,
  td {
    text-align: left;
    font-weight: var(--weight-normal);
  }

  thead th {
    font-size: var(--text-xs);
    color: var(--color-text-muted);
  }

  .box {
    width: 1%;
  }

  .file,
  .work {
    max-inline-size: 14rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .num {
    text-align: right;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  .from {
    font-size: var(--text-xs);
    color: var(--color-text-muted);
  }

  td.author {
    position: relative;
    white-space: nowrap;
  }

  .cell {
    display: inline-flex;
    gap: var(--space-2);
  }

  .cell.hidden {
    visibility: hidden;
  }

  .cell .link {
    color: inherit;
  }

  .float {
    position: absolute;
    inset-inline-start: var(--space-2);
    inset-block-start: 50%;
    translate: 0 -50%;
    z-index: var(--z-dropdown);
  }

  .who {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
  }

  .ask {
    padding: 0 var(--space-2);
    color: var(--color-warning);
    background: var(--color-warning-bg);
    border-radius: var(--radius-sm);
  }

  .muted,
  tr.out {
    color: var(--color-text-muted);
  }

  .tag {
    padding: 0 var(--space-2);
    font-size: var(--text-xs);
    color: var(--color-text-muted);
    background: var(--color-bg);
    border-radius: var(--radius-lg);
  }

  tr.picked {
    background: color-mix(in oklab, var(--color-accent) 10%, transparent);
  }

  tr.group {
    background: var(--color-bg);
  }

  tr.group .link {
    color: inherit;
    font-weight: var(--weight-bold);
  }

  .voices table {
    margin-block: var(--space-1) var(--space-2);
  }

  code {
    font-size: var(--text-xs);
  }

  .foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3) var(--space-5);
    padding-top: var(--space-3);
    font-size: var(--text-sm);
    border-top: var(--border-width) solid var(--color-border);
  }

  .foot label {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
  }

  .warn {
    font-size: var(--text-xs);
    color: var(--color-warning);
  }

  .buttons {
    display: flex;
    gap: var(--space-2);
    margin-left: auto;
  }

  .primary {
    font-weight: var(--weight-bold);
    color: var(--color-bg);
    background: var(--color-accent);
    border-color: var(--color-accent);
  }
</style>
