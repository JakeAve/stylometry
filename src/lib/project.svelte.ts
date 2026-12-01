import { untrack } from "svelte";
import {
  candidatesFrom,
  chunkText,
  distances,
  fit,
  leaveOneOut,
  nearest,
  pickBaseline,
  splitTexts,
  tokens,
  wordCounts,
  type Baseline,
  type Candidates,
  type Counts as WordCounts,
  type KnownText,
  type Loo,
  type Model,
} from "./attribution";
import { background } from "./background";
import { assignSlots, authorTexts, CAP, defaultKeys, liveKeys, type Entry } from "./entries";
import { AXES, count, pool, values, type Counts, type Measured } from "./features";
import { referenceWords, WORD_COUNT, zScore } from "./reference";
import { getProject, nextIdAfter, putProject, type StoredSample } from "./store";

export const MIN_WORDS = 100;
const SERIES = 10;
const seriesColor = (i: number) =>
  i >= 0 && i < SERIES ? `var(--series-${i + 1})` : "var(--color-text-muted)";
export const CONFIDENT_WORDS = 500;
// Attribution ballpark (Eder; measured in the layout plan): about 2,000 words per text and
// 5,000 per author is usually workable. A ballpark, not a pass mark.
export const TEXT_WORDS = 2000;
export const AUTHOR_WORDS = 5000;

// One kind of writing sample. An author makes it a known text for attribution; without one it is
// a text to attribute.
export type Sample = StoredSample;
export type SortKey = "radar" | "name" | "author" | "words";
export type SaveStatus = "new" | "saving" | "saved" | "read-only";

// ~2.7 ms of analysis per 1,000 words; words estimated as characters / 6.
const settleDelay = (chars: number) => (chars < 12_000 ? 0 : Math.min(1500, 250 + chars / 600));
// A project with this many ticked texts mounts its charts after a paint, so its texts show first,
// and fits its maps and track record in workers, showing them pending meanwhile.
// Measured on a prod build: 89 texts mount the charts in ~0.3 s, 120 in ~1.8 s; below the gate they
// mount at once and fit here, with no "Loading charts…" or skeleton flash.
const CHARTS_WAIT_TEXTS = 100;
export const chartsWait = (samples: Pick<Sample, "on">[]) =>
  samples.filter((s) => s.on).length >= CHARTS_WAIT_TEXTS;
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

// One open project: its samples, autosave, the tab lock, and every analysis the sections read.
// Create it while a component initialises, since it sets up effects.
export class ProjectState {
  key: string;
  // Whether the URL named the key, so a key with no saved project can be reported.
  asked: boolean;

  name = $state("Untitled");
  samples = $state<Sample[]>([]);
  // null follows defaultKeys until the first add or remove; `hidden` keys stay on but aren't drawn.
  radar = $state<Entry[] | null>(null);
  hidden = $state<string[]>([]);
  selId = $state(1);
  loaded = $state(false);
  locked = $state(false);
  taken = $state(false);
  missing = $state(false);
  saveStatus = $state<SaveStatus>("new");
  analysing = $state(false);
  #painted = $state(false);
  big = $derived(chartsWait(this.samples));
  // Whether the chart sections and the header's verdict may mount; reading them runs the analysis.
  charts = $derived(this.#painted || !this.big);
  // View-only: the samples keep their stored order. Third click on a column restores it.
  sort = $state<{ key: SortKey; dir: 1 | -1 } | null>(null);
  collapsed = $state<string[]>([]);
  // The drawer edits `current`; each openDrawer call bumps `drawerFocus` so it takes focus.
  drawerOpen = $state(false);
  drawerFocus = $state(0);

  #nextId = 1;
  #stored = false;
  #pending: Parameters<typeof putProject>[0] | undefined;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #anchor = 0;

  constructor(key: string, asked: boolean) {
    this.key = key;
    this.asked = asked;
    void this.#restore().then(() => this.#hold());
    addEventListener("pagehide", this.flush);

    // ponytail: writes the whole project each time; per-sample records if large projects lag.
    $effect(() => {
      const snap = $state.snapshot(this.samples);
      const saved = { radar: $state.snapshot(this.radar), hidden: $state.snapshot(this.hidden) };
      const name = this.name.trim() || "Untitled";
      const selId = this.selId;
      if (!this.loaded || !this.locked) return;
      // An untouched new project isn't saved, so opening the page doesn't litter the database.
      if (!this.#stored && name === "Untitled" && !snap.some((s) => s.text.trim())) return;
      this.#stored = true;
      this.#pending = { key: this.key, name, updated: Date.now(), selId, samples: snap, ...saved };
      untrack(() => (this.saveStatus = "saving"));
      clearTimeout(this.#timer);
      this.#timer = setTimeout(this.flush, 400);
    });

    $effect(() => {
      if (this.charts && this.disputed.length && this.loo === "pending")
        this.#runLoo(this.candidates.texts, this.baseline);
    });

    // Analysis reads each sample's settled text, which catches up once typing pauses for a delay
    // that grows with the text, so a keystroke in a long text doesn't re-run the analysis. A
    // sample seen for the first time (load, new, split) settles at once.
    // Writes #settled once per run: each write walks every derived downstream of it, so a write
    // per sample froze a 190-sample project's load for half a minute.
    $effect(() => {
      const ids = new Set<number>();
      const settled = untrack(() => this.#settled);
      let next: Map<number, string> | undefined;
      for (const { id, text } of this.samples) {
        ids.add(id);
        clearTimeout(this.#settleTimers.get(id));
        const was = settled.get(id);
        if (was === text) continue;
        const wait = was === undefined ? 0 : settleDelay(text.length);
        if (wait)
          this.#settleTimers.set(
            id,
            setTimeout(() => this.#settleAfterPaint(id, text), wait),
          );
        else (next ??= new Map(settled)).set(id, text);
      }
      if ([...settled.keys()].some((id) => !ids.has(id)))
        next = new Map([...(next ?? settled)].filter(([id]) => ids.has(id)));
      if (next) untrack(() => (this.#settled = next));
    });
  }

  #make(name = "", text = "", author = ""): Sample {
    const id = this.#nextId++;
    return { id, name: name || `Text ${id}`, author, text, on: true };
  }

  // The project lives in IndexedDB under the `?p=` key; this tab saves only while it holds the
  // project's lock, so two tabs on one project can't overwrite each other.
  async #restore() {
    const p = await getProject(this.key);
    if (p) {
      this.name = p.name;
      this.#nextId = nextIdAfter(p.samples);
      // Restored texts count as settled, so the settle effect has nothing to write on load: a write
      // after the first render would recompute every analysis a second time.
      this.#settled = new Map(p.samples.map((s) => [s.id, s.text]));
      // Older projects kept `slot` and `hidden` on each sample; they restart on the default.
      this.samples = p.samples.map(({ id, name, author, text, on }) => ({
        id,
        name,
        author,
        text,
        on,
      }));
      this.radar = p.radar ?? null;
      this.hidden = p.hidden ?? [];
      this.selId = p.selId;
      this.#stored = true;
      this.saveStatus = "saved";
    } else if (!this.samples.length) {
      this.missing = this.asked;
      this.samples.push(this.#make());
      // A new project has nowhere else to paste, so it opens on its empty text.
      this.openDrawer(this.samples[0].id);
    }
    this.loaded = true;
    requestAnimationFrame(() => setTimeout(() => (this.#painted = true)));
  }

  #hold(steal = false) {
    navigator.locks
      .request(`project:${this.key}`, steal ? { steal: true } : { ifAvailable: true }, (lock) => {
        this.locked = !!lock;
        this.taken = !lock;
        if (!lock) this.saveStatus = "read-only";
        // Held until the page closes or another tab takes it over.
        return lock ? new Promise<never>(() => {}) : undefined;
      })
      .catch(() => {
        this.locked = false;
        this.taken = true;
        this.saveStatus = "read-only";
      });
  }

  takeOver = async () => {
    await this.#restore();
    this.#hold(true);
  };

  flush = () => {
    clearTimeout(this.#timer);
    const p = this.#pending;
    this.#pending = undefined;
    if (p)
      void putProject(p).then(() => !this.#pending && this.locked && (this.saveStatus = "saved"));
  };

  current = $derived(this.samples.find((s) => s.id === this.selId));

  add = (name = "", text = "", author = "") => {
    const s = this.#make(name, text, author);
    this.samples.push(s);
    this.selId = s.id;
    this.#joinRadar([s]);
  };

  // Opens the drawer on a text, or on a new empty one (with `author` filled in) when id is null.
  openDrawer = (id: number | null, { author = "" } = {}) => {
    if (id === null) this.add("", "", author);
    else this.selId = id;
    this.drawerOpen = true;
    this.drawerFocus++;
  };

  // A saved selection takes new texts that no author mean covers, while the radar has room.
  #joinRadar(added: Sample[]) {
    if (!this.radar) return;
    const keys = this.radar.map((e) => e.key);
    for (const s of added) {
      const a = s.author.trim();
      const covered = a && this.samples.some((o) => o.id !== s.id && o.on && o.author.trim() === a);
      if (!covered && this.entries.length + keys.length - this.radar.length < CAP)
        keys.push(`s:${s.id}`);
    }
    this.radar = assignSlots(keys, this.radar);
  }

  remove = (id: number) => {
    const i = this.samples.findIndex((s) => s.id === id);
    this.samples.splice(i, 1);
    // Ids are reused after a reload, so a stale key would attach to a new sample.
    if (this.radar) this.radar = this.radar.filter((e) => e.key !== `s:${id}`);
    this.hidden = this.hidden.filter((k) => k !== `s:${id}`);
    if (this.selId === id) {
      this.selId = this.samples[Math.min(i, this.samples.length - 1)]?.id ?? 0;
      // The drawer was on this text; closing beats silently showing its neighbour.
      this.drawerOpen = false;
    }
  };

  // Shift-click ticks or unticks every visible row between the last click and this one.
  tick = (id: number, on: boolean, shift: boolean) => {
    const ids = this.groups.flatMap((g) => (this.isOpen(g) ? g.rows.map((r) => r.e.id) : []));
    const a = ids.indexOf(this.#anchor),
      b = ids.indexOf(id);
    const range = shift && a >= 0 ? ids.slice(Math.min(a, b), Math.max(a, b) + 1) : [id];
    for (const s of this.samples) if (range.includes(s.id)) s.on = on;
    this.#anchor = id;
  };

  // The first add or remove saves the default entries, so later changes keep their colours.
  togglePlot = (key: string) => {
    const keys = this.entries.map((e) => e.key);
    this.radar = assignSlots(
      keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key],
      this.entries,
    );
    this.hidden = this.hidden.filter((k) => k !== key);
  };
  toggleHidden = (key: string) =>
    (this.hidden = this.hidden.includes(key)
      ? this.hidden.filter((k) => k !== key)
      : [...this.hidden, key]);

  // Every file becomes its own sample; the selected sample takes the first if it is still empty.
  load = async (files: FileList | null | undefined) => {
    if (!files?.length) return;
    const current = this.current;
    const author = current?.author ?? "";
    for (const f of files) {
      const name = f.name.replace(/\.txt$/i, "");
      const text = await f.text();
      if (current && !current.text.trim()) {
        current.text = text;
        if (/^Text \d+$/.test(current.name)) current.name = name;
      } else this.add(name, text, author);
    }
  };

  // A block with "--- Title" lines splits into one sample per text, keeping the author.
  parts = $derived(this.current ? splitTexts(this.current.text) : []);
  split = () => {
    if (this.current) this.#replace(this.current, this.parts);
  };
  // Cuts one long text into `n` samples of about equal length, named after it.
  chunk = (id: number, n: number) => {
    const s = this.samples.find((s) => s.id === id);
    if (s)
      this.#replace(
        s,
        chunkText(s.text, n).map((text, k) => ({ label: `${s.name} ${k + 1}`, text })),
      );
  };
  #replace(s: Sample, pieces: { label: string; text: string }[]) {
    const { author, id } = s;
    const i = this.samples.indexOf(s);
    const open = this.drawerOpen;
    const wasSel = this.selId === id;
    this.remove(id);
    const added = pieces.map((p) => this.#make(p.label, p.text, author));
    this.samples.splice(i, 0, ...added);
    this.#joinRadar(added);
    if (wasSel) {
      this.selId = this.samples[i].id;
      this.drawerOpen = open; // stays on the first piece
    }
  }

  authors = $derived([...new Set(this.samples.map((s) => s.author.trim()).filter(Boolean))]);
  // One colour per author for the whole app, in project order, so every chart agrees. Texts
  // with no author take the series after the authors' where they need a colour (the radar and
  // flags); dot charts draw them as hollow rings instead. Past ten series, grey.
  #unauthored = $derived(this.samples.filter((s) => !s.author.trim()).map((s) => s.id));
  colorOf = (author: string) => seriesColor(this.authors.indexOf(author));
  colorOfSample = (s: Pick<Sample, "id" | "author">) =>
    s.author.trim()
      ? this.colorOf(s.author.trim())
      : seriesColor(this.authors.length + this.#unauthored.indexOf(s.id));
  // A radar entry's colour: an author mean's, or its text's.
  colorOfKey = (key: string) => {
    if (key.startsWith("a:")) return this.colorOf(key.slice(2));
    const s = this.samples.find((s) => `s:${s.id}` === key);
    return s ? this.colorOfSample(s) : seriesColor(-1);
  };

  #settled = $state.raw(new Map<number, string>());
  #settleTimers = new Map<number, ReturnType<typeof setTimeout>>();
  // The analysis blocks the page, so the message is painted first and cleared in the same update
  // that shows the results. A text edited again meanwhile is left to its newer timer.
  #settleAfterPaint(id: number, text: string) {
    this.analysing = true;
    requestAnimationFrame(() =>
      setTimeout(() => {
        if (this.samples.find((s) => s.id === id)?.text === text)
          this.#settled = new Map(this.#settled).set(id, text);
        this.analysing = false;
      }),
    );
  }
  #analysed = (s: Sample) => this.#settled.get(s.id) ?? s.text;

  // Keyed by text, so an edit re-measures only the sample whose text changed.
  // Counts are kept so an author mean pools them instead of re-measuring the joined texts.
  #measureCache = new Map<string, { c: Counts; m: Measured }>();
  measured = $derived.by(() => {
    const next = new Map<string, { c: Counts; m: Measured }>();
    const out = this.samples.map((s) => {
      const text = this.#analysed(s);
      let r = this.#measureCache.get(text);
      if (!r) {
        const c = count(text);
        r = { c, m: values(c) };
      }
      next.set(text, r);
      return { ...s, text, ...r };
    });
    this.#measureCache = next;
    return out;
  });

  sortBy = (key: SortKey) =>
    (this.sort =
      this.sort?.key !== key ? { key, dir: 1 } : this.sort.dir === 1 ? { key, dir: -1 } : null);
  #sortValue: Record<SortKey, (e: (typeof this.measured)[number]) => string | number> = {
    radar: (e) => this.swatch(e) || CAP + 1, // radar colour order, unplotted last
    name: (e) => e.name,
    author: (e) => e.author.trim() || "￿",
    words: (e) => e.m.words,
  };
  sampleRows = $derived.by(() => {
    const out = this.measured.map((e, i) => ({ e, s: this.samples[i] }));
    if (!this.sort) return out;
    const { key, dir } = this.sort;
    const v = this.#sortValue[key];
    return out.sort((a, b) => {
      const x = v(a.e),
        y = v(b.e);
      return dir * (typeof x === "number" ? x - (y as number) : collator.compare(x, y as string));
    });
  });
  // Rows grouped by author, groups in the order their first row sorts. One group draws no header.
  groups = $derived.by(() => {
    const by = new Map<string, typeof this.sampleRows>();
    for (const r of this.sampleRows) {
      const a = r.e.author.trim();
      by.set(a, [...(by.get(a) ?? []), r]);
    }
    return [...by].map(([author, rows]) => ({ author, rows }));
  });
  isOpen = (g: { author: string }) => this.groups.length < 2 || !this.collapsed.includes(g.author);
  toggleGroup = (author: string) =>
    (this.collapsed = this.collapsed.includes(author)
      ? this.collapsed.filter((a) => a !== author)
      : [...this.collapsed, author]);

  #cands = $derived(
    this.measured.map((e) => ({ id: e.id, author: e.author.trim(), on: e.on, words: e.m.words })),
  );
  #texts = $derived(authorTexts(this.#cands));
  #byId = $derived(new Map(this.measured.map((e) => [e.id, e])));
  entries = $derived.by((): Entry[] => {
    if (!this.radar) return assignSlots(defaultKeys(this.#cands, MIN_WORDS), []);
    const live = liveKeys(
      this.radar.map((e) => e.key),
      this.#cands,
      MIN_WORDS,
    );
    return this.radar.filter((e) => live.includes(e.key));
  });
  slotOf = (key: string) => this.entries.find((e) => e.key === key)?.slot ?? 0;
  // A sample's swatch: its colour when it, or its author's mean, is on the radar.
  swatch = (s: Sample) =>
    this.slotOf(`s:${s.id}`) || this.slotOf(`a:${s.author.trim()}`)
      ? this.colorOfSample(s)
      : undefined;
  #meanLabel = (author: string) => `${author} (mean of ${this.#texts.get(author)?.length ?? 0})`;
  shown = $derived(
    this.entries.map(({ key, slot }) => {
      let label: string, m: Measured;
      if (key.startsWith("a:")) {
        const author = key.slice(2);
        label = this.#meanLabel(author);
        m = values(pool(this.#texts.get(author)!.map((id) => this.#byId.get(id)!.c)));
      } else {
        const e = this.#byId.get(+key.slice(2))!;
        const author = e.author.trim();
        // A one-text author's only text stands for the author.
        label = this.#texts.get(author)?.length === 1 ? `${author} · ${e.name}` : e.name;
        m = e.m;
      }
      const zs = AXES.map((id) => zScore(id, m.values[id]));
      const color = this.colorOfKey(key);
      return { key, label, slot, color, hidden: this.hidden.includes(key), m, zs };
    }),
  );
  plottable = $derived(this.measured.filter((e) => e.on && e.m.words >= MIN_WORDS));
  // Author means first, then single samples, leaving out what's already on.
  addable = $derived.by(() => {
    const on = new Set(this.entries.map((e) => e.key));
    const authorKeys = [...this.#texts].filter(([, ids]) => ids.length >= 2).map(([a]) => `a:${a}`);
    return liveKeys(
      [...authorKeys, ...this.plottable.map((e) => `s:${e.id}`)],
      this.#cands,
      MIN_WORDS,
    )
      .filter((k) => !on.has(k))
      .map((key) => {
        if (key.startsWith("a:")) return { key, label: this.#meanLabel(key.slice(2)) };
        const e = this.#byId.get(+key.slice(2))!;
        return { key, label: e.name + (e.author.trim() ? ` · ${e.author}` : "") };
      });
  });

  // Reads only each sample's text, so renaming doesn't redo it; the cache keeps an edit from
  // re-tokenizing every other known text.
  #tokenCache = new Map<string, string[]>();
  ready = $derived.by(() => {
    const next = new Map<string, string[]>();
    const byAuthor = new Map<string, { label: string; toks: string[] }[]>();
    for (const s of this.samples) {
      const a = s.author.trim();
      const text = this.#analysed(s);
      if (!s.on || !a || !text.trim()) continue;
      const toks = this.#tokenCache.get(text) ?? tokens(text);
      next.set(text, toks);
      byAuthor.set(a, [...(byAuthor.get(a) ?? []), { label: s.name, toks }]);
    }
    this.#tokenCache = next;
    return [...byAuthor].map(([author, texts]) => ({ author, texts }));
  });
  enough = $derived(this.ready.filter((a) => a.texts.length >= 2));
  // Authors with one ticked text: while there are any, words are weighed against the reference
  // corpus and every comparison is Provisional.
  thin = $derived(this.ready.filter((a) => a.texts.length === 1).map((a) => a.author));
  baseline = $derived<Baseline>(
    this.ready.length ? pickBaseline(this.ready.flatMap((a) => a.texts.map(() => a))) : "reference",
  );
  // Reuses the vocabulary and counts while the same token arrays go to the same authors, so a
  // rename only relabels.
  #lastKnown:
    | { authors: string[]; toks: string[][]; baseline: Baseline; result: Candidates }
    | undefined;
  candidates = $derived.by((): Candidates => {
    const baseline = this.baseline;
    const texts = this.ready.flatMap((a) => a.texts.map((t) => ({ ...t, author: a.author })));
    const last = this.#lastKnown;
    const same =
      last?.baseline === baseline &&
      last.toks.length === texts.length &&
      texts.every((t, i) => t.toks === last.toks[i] && t.author === last.authors[i]);
    if (!same) {
      const result = texts.length
        ? candidatesFrom(this.ready, undefined, baseline)
        : { vocab: referenceWords(WORD_COUNT).vocab, texts: [] };
      this.#lastKnown = {
        authors: texts.map((t) => t.author),
        toks: texts.map((t) => t.toks),
        baseline,
        result,
      };
    }
    const { vocab, texts: counted } = this.#lastKnown!.result;
    return { vocab, texts: counted.map((t, i) => ({ ...t, label: texts[i].label })) };
  });
  disputed = $derived(
    this.measured.filter((e) => e.on && !e.author.trim() && e.m.words >= MIN_WORDS),
  );
  // Fitted once here, so the comparing and verdict sections and the header share them. With no
  // known texts there are no authors, only the reference's mean and spread to score words by.
  model = $derived.by((): Model => {
    const { texts } = this.candidates;
    if (texts.length) return fit(texts, this.baseline);
    const { mean, sd } = referenceWords(WORD_COUNT);
    return { authors: [], mean, sd, centroids: [], baseline: "reference" };
  });
  // The track record: null until two authors exist and one of them has two texts to hold out.
  // A big project works it out in a worker: "pending" until the result for these texts is back.
  #looDone = $state.raw<{ texts: KnownText[]; baseline?: Baseline; result: Loo }>();
  #runLoo = background("loo", (result, [texts, baseline]) => {
    this.#looDone = { texts, baseline, result };
  });
  loo = $derived.by((): Loo | null | "pending" => {
    if (this.model.authors.length < 2 || !this.enough.length) return null;
    const { texts } = this.candidates;
    if (!this.big) return leaveOneOut(texts, this.baseline);
    const done = this.#looDone;
    return done?.texts === texts && done.baseline === this.baseline ? done.result : "pending";
  });
  // Each text with no author, counted on the comparison vocabulary, with its distance to each
  // author and the nearest ("" with no authors). Counts are kept while the vocabulary is the same array.
  #countCache = new Map<string, WordCounts>();
  #countVocab: string[] = [];
  tested = $derived.by(() => {
    const { candidates, model } = this;
    const fresh = this.#countVocab === candidates.vocab;
    const next = new Map<string, WordCounts>();
    const out = this.disputed.map((e) => {
      const c =
        (fresh ? this.#countCache.get(e.text) : undefined) ?? wordCounts(e.text, candidates.vocab);
      next.set(e.text, c);
      return {
        id: e.id,
        label: e.name,
        text: e.text,
        c,
        d: distances(model, c),
        best: model.authors.length ? nearest(model, c) : "",
      };
    });
    this.#countCache = next;
    this.#countVocab = candidates.vocab;
    return out;
  });
  // Every text the comparisons place: known texts, then those with no author.
  textCount = $derived(this.candidates.texts.length + this.tested.length);
  // The header's one line: where each text with no author sits, and how often held-out texts go back.
  verdict = $derived.by(() => {
    const { loo, tested } = this;
    if (this.model.authors.length < 2 || !tested.length) return null;
    return { texts: tested, loo, provisional: this.thin.length > 0 };
  });
}
