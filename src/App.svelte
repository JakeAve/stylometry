<script lang="ts">
  import { untrack } from "svelte";
  import {
    AXES,
    count,
    FEATURE_LABELS,
    pool,
    values,
    type Counts,
    type FeatureId,
    type Measured,
  } from "./lib/features";
  import { assignSlots, authorTexts, CAP, defaultKeys, liveKeys, type Entry } from "./lib/entries";
  import { candidatesFrom, splitTexts, tokens, type Candidates } from "./lib/attribution";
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
  import {
    deleteProject,
    getProject,
    listProjects,
    nextIdAfter,
    projectKey,
    putProject,
    type Project,
    type ProjectSummary,
    type StoredSample,
  } from "./lib/store";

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

  // One kind of writing sample. An author makes it a known text for attribution; without one it is
  // a text to attribute.
  type Sample = StoredSample;
  let nextId = 1;
  function make(name = "", text = "", author = ""): Sample {
    const id = nextId++;
    return { id, name: name || `Text ${id}`, author, text, on: true };
  }
  let samples = $state<Sample[]>([]);
  // null follows defaultKeys until the first add or remove; `hidden` keys stay on but aren't drawn.
  let radar = $state<Entry[] | null>(null);
  let hidden = $state<string[]>([]);
  let overlayType = $state<SourceType | "">("");
  let selId = $state(1);
  const current = $derived(samples.find((s) => s.id === selId));

  // The project lives in IndexedDB under the `?p=` key; this tab saves only while it holds the
  // project's lock, so two tabs on one project can't overwrite each other.
  let key = $state("");
  let asked = false;
  let projectName = $state("Untitled");
  let loaded = $state(false);
  let locked = $state(false);
  let taken = $state(false);
  let missing = $state(false);
  let stored = false;

  async function restore() {
    const p = await getProject(key);
    if (p) {
      projectName = p.name;
      nextId = nextIdAfter(p.samples);
      settled = new Map(); // restored texts are analysed at once
      // Older projects kept `slot` and `hidden` on each sample; they restart on the default.
      samples = p.samples.map(({ id, name, author, text, on }) => ({ id, name, author, text, on }));
      radar = p.radar ?? null;
      hidden = p.hidden ?? [];
      selId = p.selId;
      stored = true;
    } else if (!samples.length) {
      missing = asked;
      samples.push(make());
    }
    loaded = true;
  }

  function hold(steal = false) {
    navigator.locks
      .request(`project:${key}`, steal ? { steal: true } : { ifAvailable: true }, (lock) => {
        locked = !!lock;
        taken = !lock;
        // Held until the page closes or another tab takes it over.
        return lock ? new Promise<never>(() => {}) : undefined;
      })
      .catch(() => {
        locked = false;
        taken = true;
      });
  }

  async function takeOver() {
    await restore();
    hold(true);
  }

  projectKey()
    .then((k) => ({ key, asked } = k))
    .then(restore)
    .then(() => hold());

  let projects = $state<ProjectSummary[]>([]);
  const refreshProjects = async () => (projects = await listProjects());

  async function removeProject(p: ProjectSummary) {
    if (!confirm(`Delete "${p.name}" and its ${p.count} texts? This can't be undone.`)) return;
    if (p.key === key) {
      // Stop saving first, or the pending write would bring it back.
      locked = false;
      pending = undefined;
      clearTimeout(timer);
    }
    await deleteProject(p.key);
    if (p.key === key) location.href = location.pathname;
    else await refreshProjects();
  }

  // ponytail: writes the whole project each time; per-sample records if large projects lag.
  let pending: Project | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function flush() {
    clearTimeout(timer);
    if (pending) putProject(pending);
    pending = undefined;
  }
  $effect(() => {
    const snap = $state.snapshot(samples);
    const saved = { radar: $state.snapshot(radar), hidden: $state.snapshot(hidden) };
    const name = projectName.trim() || "Untitled";
    if (!loaded || !locked) return;
    // An untouched new project isn't saved, so opening the page doesn't litter the database.
    if (!stored && name === "Untitled" && !snap.some((s) => s.text.trim())) return;
    stored = true;
    pending = { key, name, updated: Date.now(), selId, samples: snap, ...saved };
    clearTimeout(timer);
    timer = setTimeout(flush, 400);
  });
  addEventListener("pagehide", flush);

  function add(name = "", text = "", author = "") {
    const s = make(name, text, author);
    samples.push(s);
    selId = s.id;
    joinRadar([s]);
  }

  // A saved selection takes new texts that no author mean covers, while the radar has room.
  function joinRadar(added: Sample[]) {
    if (!radar) return;
    const keys = radar.map((e) => e.key);
    for (const s of added) {
      const a = s.author.trim();
      const covered = a && samples.some((o) => o.id !== s.id && o.on && o.author.trim() === a);
      if (!covered && entries.length + keys.length - radar.length < CAP) keys.push(`s:${s.id}`);
    }
    radar = assignSlots(keys, radar);
  }

  function remove(id: number) {
    const i = samples.findIndex((s) => s.id === id);
    samples.splice(i, 1);
    // Ids are reused after a reload, so a stale key would attach to a new sample.
    if (radar) radar = radar.filter((e) => e.key !== `s:${id}`);
    hidden = hidden.filter((k) => k !== `s:${id}`);
    if (selId === id) selId = samples[Math.min(i, samples.length - 1)]?.id ?? 0;
  }

  // Shift-click ticks or unticks every visible row between the last click and this one.
  let anchor = 0;
  function tick(id: number, on: boolean, shift: boolean) {
    const ids = groups.flatMap((g) => (isOpen(g) ? g.rows.map((r) => r.e.id) : []));
    const a = ids.indexOf(anchor),
      b = ids.indexOf(id);
    const range = shift && a >= 0 ? ids.slice(Math.min(a, b), Math.max(a, b) + 1) : [id];
    for (const s of samples) if (range.includes(s.id)) s.on = on;
    anchor = id;
  }

  // The first add or remove saves the default entries, so later changes keep their colours.
  function togglePlot(key: string) {
    const keys = entries.map((e) => e.key);
    radar = assignSlots(keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key], entries);
    hidden = hidden.filter((k) => k !== key);
  }
  const toggleHidden = (key: string) =>
    (hidden = hidden.includes(key) ? hidden.filter((k) => k !== key) : [...hidden, key]);

  // Every file becomes its own sample; the selected sample takes the first if it is still empty.
  async function load(files: FileList | null | undefined) {
    if (!files?.length) return;
    const author = current?.author ?? "";
    for (const f of files) {
      const name = f.name.replace(/\.txt$/i, "");
      const text = await f.text();
      if (current && !current.text.trim()) {
        current.text = text;
        if (/^Text \d+$/.test(current.name)) current.name = name;
      } else add(name, text, author);
    }
  }

  // A block with "--- Title" lines splits into one sample per text, keeping the author.
  const parts = $derived(current ? splitTexts(current.text) : []);
  function split() {
    if (!current) return;
    const { author, id } = current;
    const i = samples.indexOf(current);
    const pieces = parts;
    remove(id);
    const added = pieces.map((p) => make(p.label, p.text, author));
    samples.splice(i, 0, ...added);
    joinRadar(added);
    selId = samples[i].id;
  }

  const authors = $derived([...new Set(samples.map((s) => s.author.trim()).filter(Boolean))]);

  // Analysis reads each sample's settled text, which catches up once typing pauses for a delay
  // that grows with the text, so a keystroke in a long text doesn't re-run the analysis. A sample
  // seen for the first time (load, new, split) settles at once.
  let settled = $state.raw(new Map<number, string>());
  const timers = new Map<number, ReturnType<typeof setTimeout>>();
  // ~2.7 ms of analysis per 1,000 words; words estimated as characters / 6.
  const settleDelay = (chars: number) =>
    chars < 12_000 ? 0 : Math.min(1500, 250 + chars / 600);
  const settle = (id: number, text: string) => (settled = new Map(settled).set(id, text));
  // The analysis blocks the page, so the message is painted first and cleared in the same update
  // that shows the results. A text edited again meanwhile is left to its newer timer.
  let analysing = $state(false);
  function settleAfterPaint(id: number, text: string) {
    analysing = true;
    requestAnimationFrame(() =>
      setTimeout(() => {
        if (samples.find((s) => s.id === id)?.text === text) settle(id, text);
        analysing = false;
      }),
    );
  }
  $effect(() => {
    const ids = new Set<number>();
    for (const { id, text } of samples) {
      ids.add(id);
      clearTimeout(timers.get(id));
      const was = untrack(() => settled.get(id));
      if (was === text) continue;
      const wait = was === undefined ? 0 : settleDelay(text.length);
      if (wait) timers.set(id, setTimeout(() => settleAfterPaint(id, text), wait));
      else untrack(() => settle(id, text));
    }
    untrack(() => {
      if ([...settled.keys()].some((id) => !ids.has(id)))
        settled = new Map([...settled].filter(([id]) => ids.has(id)));
    });
  });
  const analysed = (s: Sample) => settled.get(s.id) ?? s.text;

  // Keyed by text, so an edit re-measures only the sample whose text changed.
  // Counts are kept so an author mean pools them instead of re-measuring the joined texts.
  let measureCache = new Map<string, { c: Counts; m: Measured }>();
  const measured = $derived.by(() => {
    const next = new Map<string, { c: Counts; m: Measured }>();
    const out = samples.map((s) => {
      const text = analysed(s);
      let r = measureCache.get(text);
      if (!r) {
        const c = count(text);
        r = { c, m: values(c) };
      }
      next.set(text, r);
      return { ...s, text, ...r };
    });
    measureCache = next;
    return out;
  });
  type SortKey = "radar" | "name" | "author" | "words";
  // View-only: the samples keep their stored order. Third click on a column restores it.
  let sort = $state<{ key: SortKey; dir: 1 | -1 } | null>(null);
  const sortBy = (key: SortKey) =>
    (sort = sort?.key !== key ? { key, dir: 1 } : sort.dir === 1 ? { key, dir: -1 } : null);
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
  const sortValue: Record<SortKey, (e: (typeof measured)[number]) => string | number> = {
    radar: (e) => swatch(e) || CAP + 1, // radar colour order, unplotted last
    name: (e) => e.name,
    author: (e) => e.author.trim() || "\uffff",
    words: (e) => e.m.words,
  };
  const sampleRows = $derived.by(() => {
    const out = measured.map((e, i) => ({ e, s: samples[i] }));
    if (!sort) return out;
    const { key, dir } = sort;
    const v = sortValue[key];
    return out.sort((a, b) => {
      const x = v(a.e),
        y = v(b.e);
      return dir * (typeof x === "number" ? x - (y as number) : collator.compare(x, y as string));
    });
  });
  // Rows grouped by author, groups in the order their first row sorts. One group draws no header.
  const groups = $derived.by(() => {
    const by = new Map<string, typeof sampleRows>();
    for (const r of sampleRows) {
      const a = r.e.author.trim();
      by.set(a, [...(by.get(a) ?? []), r]);
    }
    return [...by].map(([author, rows]) => ({ author, rows }));
  });
  let collapsed = $state<string[]>([]);
  const isOpen = (g: { author: string }) => groups.length < 2 || !collapsed.includes(g.author);

  const cands = $derived(
    measured.map((e) => ({ id: e.id, author: e.author.trim(), on: e.on, words: e.m.words })),
  );
  const texts = $derived(authorTexts(cands));
  const byId = $derived(new Map(measured.map((e) => [e.id, e])));
  const entries = $derived.by((): Entry[] => {
    if (!radar) return assignSlots(defaultKeys(cands, MIN_WORDS), []);
    const live = liveKeys(
      radar.map((e) => e.key),
      cands,
      MIN_WORDS,
    );
    return radar.filter((e) => live.includes(e.key));
  });
  const slotOf = (key: string) => entries.find((e) => e.key === key)?.slot ?? 0;
  // A sample's colour: its own entry, else its author's mean.
  const swatch = (s: Sample) => slotOf(`s:${s.id}`) || slotOf(`a:${s.author.trim()}`);
  const meanLabel = (author: string) => `${author} (mean of ${texts.get(author)?.length ?? 0})`;
  const shown = $derived(
    entries.map(({ key, slot }) => {
      let label: string, m: Measured;
      if (key.startsWith("a:")) {
        const author = key.slice(2);
        label = meanLabel(author);
        m = values(pool(texts.get(author)!.map((id) => byId.get(id)!.c)));
      } else {
        const e = byId.get(+key.slice(2))!;
        const author = e.author.trim();
        // A one-text author's only text stands for the author.
        label = texts.get(author)?.length === 1 ? `${author} · ${e.name}` : e.name;
        m = e.m;
      }
      const zs = AXES.map((id) => zScore(id, m.values[id]));
      return { key, label, slot, hidden: hidden.includes(key), m, zs };
    }),
  );
  const plottable = $derived(measured.filter((e) => e.on && e.m.words >= MIN_WORDS));
  // Author means first, then single samples, leaving out what's already on.
  const addable = $derived.by(() => {
    const on = new Set(entries.map((e) => e.key));
    const authorKeys = [...texts].filter(([, ids]) => ids.length >= 2).map(([a]) => `a:${a}`);
    return liveKeys([...authorKeys, ...plottable.map((e) => `s:${e.id}`)], cands, MIN_WORDS)
      .filter((k) => !on.has(k))
      .map((key) => {
        if (key.startsWith("a:")) return { key, label: meanLabel(key.slice(2)) };
        const e = byId.get(+key.slice(2))!;
        return { key, label: e.name + (e.author.trim() ? ` · ${e.author}` : "") };
      });
  });
  const series = $derived(
    shown.filter((e) => !e.hidden).map((e) => ({ label: e.label, slot: e.slot, zs: e.zs })),
  );
  const overlay = $derived(
    overlayType ? AXES.map((id) => zScore(id, means[overlayType as SourceType][id])) : undefined,
  );
  const rows = $derived(
    AXES.flatMap((id) => (id === "involvement" ? [id, "involvementUnquoted" as const] : [id])),
  );

  // Reads only each sample's text, so renaming doesn't redo it; the cache keeps an edit from
  // re-tokenizing every other known text.
  let tokenCache = new Map<string, string[]>();
  const ready = $derived.by(() => {
    const next = new Map<string, string[]>();
    const byAuthor = new Map<string, { label: string; toks: string[] }[]>();
    for (const s of samples) {
      const a = s.author.trim();
      const text = analysed(s);
      if (!s.on || !a || !text.trim()) continue;
      const toks = tokenCache.get(text) ?? tokens(text);
      next.set(text, toks);
      byAuthor.set(a, [...(byAuthor.get(a) ?? []), { label: s.name, toks }]);
    }
    tokenCache = next;
    return [...byAuthor].map(([author, texts]) => ({ author, texts }));
  });
  const enough = $derived(ready.filter((a) => a.texts.length >= 2));
  // Reuses the vocabulary and counts while the same token arrays go to the same authors, so a
  // rename only relabels.
  let lastKnown: { authors: string[]; toks: string[][]; result: Candidates } | undefined;
  const candidates = $derived.by(() => {
    if (enough.length < 2) return null;
    const texts = enough.flatMap((a) => a.texts.map((t) => ({ ...t, author: a.author })));
    const same =
      lastKnown?.toks.length === texts.length &&
      texts.every((t, i) => t.toks === lastKnown!.toks[i] && t.author === lastKnown!.authors[i]);
    if (!same) {
      const result = candidatesFrom(enough);
      lastKnown = { authors: texts.map((t) => t.author), toks: texts.map((t) => t.toks), result };
    }
    const { vocab, texts: counted } = lastKnown!.result;
    return { vocab, texts: counted.map((t, i) => ({ ...t, label: texts[i].label })) };
  });
  const disputed = $derived(
    measured.filter((e) => e.on && !e.author.trim() && e.m.words >= MIN_WORDS),
  );

  const fmt = (v: number | null, digits: number) => (v === null ? "not enough text" : v.toFixed(digits));
  const signed = (z: number | null) => (z !== null && z > 0 ? "+" : "") + fmt(z, 2);
</script>

<svelte:head>
  <title>{loaded && !missing ? `${projectName.trim() || "Untitled"} · ` : ""}Stylometry</title>
</svelte:head>

<main>
  <h1>Stylometry</h1>
  <p class="lede">
    Paste texts to see their style against a reference corpus. Everything runs in this page and
    nothing leaves your computer; texts are saved in this browser.
  </p>

  {#if !loaded}
    <p class="loading" role="status">Loading project…</p>
  {/if}

  {#if missing}
    <p class="banner" role="status">
      No project found.
      <a class="button" href="?new">Create a new one</a>
    </p>
  {/if}

  <nav class="project" aria-label="Project" hidden={!loaded || missing}>
    <input
      aria-label="Project name"
      bind:value={projectName}
      onblur={() => (projectName = projectName.trim() || "Untitled")}
      disabled={taken}
      autocomplete="off"
    />
    <details ontoggle={(ev) => ev.currentTarget.open && refreshProjects()}>
      <summary>Projects</summary>
      <ul>
        {#each projects as p (p.key)}
          <li>
            <a href="?p={p.key}" aria-current={p.key === key ? "page" : undefined}>{p.name}</a>
            <span class="unit">
              {p.count}
              {p.count === 1 ? "text" : "texts"} · {new Date(p.updated).toLocaleString(undefined, {
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </span>
            <button type="button" class="quiet" onclick={() => removeProject(p)}>Delete</button>
          </li>
        {:else}
          <li class="unit">Nothing saved yet.</li>
        {/each}
      </ul>
      <a class="button" href="?new">+ New project</a>
    </details>
  </nav>

  {#if taken}
    <p class="banner" role="status">
      This project is open in another tab, so changes here aren't saved.
      <button type="button" onclick={takeOver}>Edit here</button>
    </p>
  {/if}

  <section class="inputs" aria-label="Writing samples" inert={taken} hidden={!loaded || missing}>
    <div class="scroll list">
      <table class="samples">
        <caption>
          Writing samples. Tick the ones to analyse; up to {CAP} go on the radar. Give a
          sample an author to use it as a known text for attribution.
        </caption>
        <thead>
          <tr>
            <th scope="col">
              <input
                type="checkbox"
                aria-label="Analyse all"
                checked={samples.length > 0 && samples.every((s) => s.on)}
                indeterminate={samples.some((s) => s.on) && !samples.every((s) => s.on)}
                onchange={(ev) => {
                  const on = ev.currentTarget.checked;
                  for (const s of samples) s.on = on;
                }}
              />
            </th>
            {#each [["radar", "Radar"], ["name", "Name"], ["author", "Author"], ["words", "Words"]] as const as [key, label] (key)}
              <th
                scope="col"
                aria-sort={sort?.key === key ? (sort.dir === 1 ? "ascending" : "descending") : undefined}
              >
                <button type="button" class="link sort" onclick={() => sortBy(key)}>
                  {label}<span class="arrow" aria-hidden="true"
                    >{sort?.key === key ? (sort.dir === 1 ? "▲" : "▼") : ""}</span
                  >
                </button>
              </th>
            {/each}
          </tr>
        </thead>
        {#each groups as g (g.author)}
          {@const n = g.rows.filter((r) => r.e.on).length}
          {@const label = g.author || "unknown"}
          <tbody>
          {#if groups.length > 1}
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
                  aria-expanded={isOpen(g)}
                  onclick={() =>
                    (collapsed = isOpen(g)
                      ? [...collapsed, g.author]
                      : collapsed.filter((a) => a !== g.author))}
                >
                  <span class="arrow" aria-hidden="true">{isOpen(g) ? "▾" : "▸"}</span>{label}
                </button>
                <span class="unit">
                  {n} of {g.rows.length} analysed · {g.rows
                    .reduce((t, r) => t + r.e.m.words, 0)
                    .toLocaleString()} words
                </span>
              </th>
            </tr>
          {/if}
          {#each isOpen(g) ? g.rows : [] as { e } (e.id)}
            {@const plotted = slotOf(`s:${e.id}`) > 0}
            {@const slot = swatch(e)}
            <tr class:selected={e.id === selId} class:off={!e.on} onclick={() => (selId = e.id)}>
              <td>
                <input
                  type="checkbox"
                  aria-label="Analyse {e.name}"
                  checked={e.on}
                  onclick={(ev) => {
                    ev.stopPropagation();
                    tick(e.id, ev.currentTarget.checked, ev.shiftKey);
                  }}
                />
              </td>
              <td>
                <button
                  type="button"
                  class="plot"
                  aria-label="Plot {e.name} on the radar"
                  aria-pressed={plotted}
                  disabled={!plotted && (!e.on || e.m.words < MIN_WORDS || entries.length >= CAP)}
                  title={!plotted && entries.length >= CAP ? `The radar holds ${CAP}` : undefined}
                  onclick={(ev) => {
                    ev.stopPropagation();
                    togglePlot(`s:${e.id}`);
                  }}
                >
                  <span class="key" style:--c={slot ? `var(--series-${slot})` : "transparent"}
                  ></span>
                </button>
              </td>
              <th scope="row">
                <button type="button" class="link" aria-pressed={e.id === selId}>{e.name}</button>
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
      <button type="button" class="add" onclick={() => add()}>+ Sample</button>
      <label class="file">
        Add files
        <input
          type="file"
          accept=".txt,text/plain"
          multiple
          onchange={async (ev) => {
            const input = ev.currentTarget;
            await load(input.files);
            input.value = "";
          }}
        />
      </label>
      <span class="count">
        {samples.filter((s) => s.on).length} of {samples.length} analysed · {shown.length} on the radar
      </span>
    </div>

    {#if current}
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
          {#if swatch(current)}<span class="key" style:--c="var(--series-{swatch(current)})"></span>{/if}
          <input aria-label="Name" bind:value={current.name} autocomplete="off" />
          <input
            class="author-input"
            aria-label="Author"
            placeholder="Author (optional)"
            list="authors"
            bind:value={current.author}
            autocomplete="off"
          />
          <button type="button" class="quiet" onclick={() => remove(current.id)}>Remove</button>
        </div>
        <textarea
          aria-label="{current.name} text"
          bind:value={current.text}
          rows="8"
          spellcheck="false"
          autocomplete="off"
          placeholder="Paste a text of 100 words or more, or drop .txt files here."
        ></textarea>
        <p class="count status" role="status">{analysing ? "Running analytics…" : ""}</p>
        {#if parts.length > 1}
          <p class="count">
            This holds {parts.length} texts marked with "---" lines.
            <button type="button" class="quiet" onclick={split}>Split into {parts.length} samples</button>
          </p>
        {/if}
      </div>
    {/if}
    <datalist id="authors">
      {#each authors as a (a)}<option value={a}></option>{/each}
    </datalist>
    {#if !candidates && ready.length}
      <p class="count">
        Attribution needs two authors with two or more ticked samples each{#if !disputed.length},
          and a ticked sample with no author to attribute{/if}.
      </p>
    {/if}
  </section>

  {#if plottable.length}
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
      <div class="on-radar" role="group" aria-label="On the radar">
        {#each shown as e (e.key)}
          <span class="chip" class:hidden={e.hidden}>
            <button
              type="button"
              aria-label="Show {e.label}"
              aria-pressed={!e.hidden}
              onclick={() => toggleHidden(e.key)}
            >
              <span class="key" style:--c="var(--series-{e.slot})"></span>{e.label}
            </button>
            <button
              type="button"
              class="remove"
              aria-label="Take {e.label} off the radar"
              onclick={() => togglePlot(e.key)}>×</button
            >
          </span>
        {/each}
        {#if addable.length}
          <select
            aria-label="Add to the radar"
            disabled={entries.length >= CAP}
            value=""
            onchange={(ev) => {
              togglePlot(ev.currentTarget.value);
              ev.currentTarget.value = "";
            }}
          >
            <option value="">
              {entries.length < CAP ? "+ Add to radar" : `Radar full (${CAP})`}
            </option>
            {#each addable as a (a.key)}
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
              {#each shown as e (e.key)}<th scope="col">{e.label}</th>{/each}
            </tr>
          </thead>
          <tbody>
            {#each rows as id (id)}
              <tr class:secondary={id === "involvementUnquoted"}>
                <th scope="row">
                  {FEATURE_LABELS[id]}
                  <span class="unit">{UNITS[id] ?? "per 1,000 words"}</span>
                </th>
                {#each shown as e (e.key)}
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
                {#each shown as e (e.key)}<th scope="col">{e.label}</th>{/each}
              </tr>
            </thead>
            <tbody>
              {#each shown as a (a.key)}
                <tr>
                  <th scope="row">{a.label}</th>
                  {#each shown as b (b.key)}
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

  {/if}

  {#if candidates && disputed.length}
    <section aria-labelledby="attribution-title">
      <h2 id="attribution-title">Attribution</h2>
      <Attribution
        {candidates}
        known={enough}
        texts={disputed.map((e) => ({ id: e.id, label: e.name, slot: slotOf(`s:${e.id}`), text: e.text }))}
        authorSlot={(a) => slotOf(`a:${a}`)}
      />
    </section>
  {/if}

  {#if shown.length}
    <Flags texts={shown.map((e) => ({ key: e.key, label: e.label, slot: e.slot, values: e.m.values }))} />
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

  /* Holds its line while empty, so the message appearing doesn't shift the page. */
  .status {
    min-block-size: 1lh;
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




  /* Shown only if loading is slow enough to notice. */
  .loading {
    color: var(--color-text-muted);
    animation: appear 0s 300ms both;
  }

  @keyframes appear {
    from {
      visibility: hidden;
    }
  }

  .banner {
    padding: var(--space-2) var(--space-3);
    border: var(--border-width) solid var(--color-accent);
    border-radius: var(--radius-md);
  }

  .project {
    display: grid;
    gap: var(--space-2);
  }

  .project summary {
    cursor: pointer;
    color: var(--color-text-muted);
    font-size: var(--text-sm);
  }

  .project ul {
    list-style: none;
    margin: var(--space-2) 0;
    padding: 0;
  }

  .project li {
    display: flex;
    align-items: baseline;
    gap: var(--space-3);
    padding: var(--space-1) 0;
    border-bottom: var(--border-width) solid var(--color-border);
  }

  .project li .unit {
    margin-right: auto;
  }

  .project li a {
    color: var(--color-text);
  }

  .project a[aria-current="page"] {
    font-weight: var(--weight-bold);
  }

  a.button {
    display: inline-block;
    padding: var(--space-1) var(--space-3);
    font-size: var(--text-sm);
    color: var(--color-text);
    text-decoration: none;
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface);
  }

  .banner a.button,
  .banner button {
    margin-left: var(--space-2);
  }

  .inputs {
    display: grid;
    gap: var(--space-3);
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

  .list {
    max-height: var(--list-max-height);
    overflow-y: auto;
    border-bottom: var(--border-width) solid var(--color-border);
  }

  .samples thead th {
    position: sticky;
    top: 0;
    z-index: 1;
    background: var(--color-bg);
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
    margin-left: 0;
    font-size: var(--text-sm);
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
    flex: none;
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
    font: inherit;
    cursor: pointer;
  }

  button.sort .arrow {
    display: inline-block;
    width: 1em;
    margin-left: var(--space-1);
    font-size: var(--text-xs);
  }

  button.link {
    border: none;
    background: none;
    padding: 0;
    text-align: left;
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

  .author-input {
    font-weight: var(--weight-normal);
  }
</style>
