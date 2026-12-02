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
import { collectFiles, uniquePath, type Collected } from "./files";
import { apply, diff, History, type Step } from "./history";
import {
  addMessage,
  applyReview,
  fingerprint,
  matchAuthor,
  planAdd,
  readAll,
  type Adding,
  type Incoming,
  type ReviewRow,
  type VoiceTo,
} from "./intake";
import { referenceWords, WORD_COUNT, zScore } from "./reference";
import { assignSeries, pickSeries, SERIES } from "./colors";
import { getProject, nextIdAfter, putProject, type StoredSample } from "./store";
import { groupRows, worksOf } from "./works";

export const MIN_WORDS = 100;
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
export type SortKey = "radar" | "name" | "words";
export type SaveStatus = "new" | "saving" | "saved" | "read-only";
type Extra = {
  radar: Entry[] | null;
  hidden: string[];
  aliases: Record<string, string>;
  colors: Record<string, number>;
};
type ToastAction = { label: string; run: () => void };
// Files read and waiting for the review panel. Each file's changes are kept by its path, apart
// from what was read, so re-reading them (the split toggle) keeps them.
export type Review = {
  collected: Collected[];
  items: Incoming[];
  on: boolean;
  split: boolean;
  remember: boolean;
  rows: Record<string, ReviewRow>;
  voices: Record<string, VoiceTo>;
};

// Past this many texts the list opens with its authors and works collapsed.
const OPEN_TEXTS = 50;
// Switch toggles reach the analysis this long after the last one, so a run of clicks recomputes once.
const SETTLE_ON_MS = 300;
const TOAST_MS = 8000;
const sameFields = <T extends object>(a: T, b: T) =>
  (Object.keys(a) as (keyof T)[]).every((k) => a[k] === b[k]);
// The previous array when nothing in it changed, so deriveds downstream don't re-run.
const keep = <T>(last: T[] | undefined, next: T[], eq: (a: T, b: T) => boolean) =>
  last && last.length === next.length && next.every((x, i) => eq(x, last[i])) ? last : next;
const plural = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? "" : "s"}`;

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
  big = $derived.by(() => chartsWait(this.#inputs));
  // Whether the chart sections and the header's verdict may mount; reading them runs the analysis.
  charts = $derived(this.#painted || !this.big);
  // View-only: the samples keep their stored order. Third click on a column restores it.
  sort = $state<{ key: SortKey; dir: 1 | -1 } | null>(null);
  // Only the author (`a:<author>`) and work (`w:<author>/<work>`) rows flipped from the default.
  open = $state<Record<string, boolean>>({});
  view = $state<"all" | "on" | "off">("all");
  picked = $state<number[]>([]);
  toast = $state<{ text: string; actions: ToastAction[] } | null>(null);
  // The drawer edits `current`; each openDrawer call bumps `drawerFocus` so it takes focus.
  drawerOpen = $state(false);
  drawerFocus = $state(0);
  // `--- Name` → author matches the user asked to remember; saved with the project.
  aliases = $state<Record<string, string>>({});
  // Author → series index the user picked (-1: no colour); the rest are assigned (colors.ts).
  colors = $state<Record<string, number>>({});
  // Ids from the latest add, until the next change; the list marks them new.
  fresh = $state<number[]>([]);
  reading = $state<{ done: number; total: number } | null>(null);
  review = $state<Review | null>(null);
  // A text whose author cell the list should open (a pasted text).
  editAuthorId = $state<number | null>(null);

  #nextId = 1;
  #stored = false;
  #pending: Parameters<typeof putProject>[0] | undefined;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #anchor = 0;
  #history = new History<Sample, Extra>();
  #toastTimer: ReturnType<typeof setTimeout> | undefined;
  // The analysis's `on` for texts switched in the last SETTLE_ON_MS: their value before the switch.
  #heldOn = $state.raw(new Map<number, boolean>());
  #heldTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(key: string, asked: boolean) {
    this.key = key;
    this.asked = asked;
    void this.#restore().then(() => this.#hold());
    addEventListener("pagehide", this.flush);

    // ponytail: writes the whole project each time; per-sample records if large projects lag.
    $effect(() => {
      const snap = $state.snapshot(this.samples);
      const saved = {
        radar: $state.snapshot(this.radar),
        hidden: $state.snapshot(this.hidden),
        aliases: $state.snapshot(this.aliases),
        colors: $state.snapshot(this.colors),
      };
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

  #make(name = "", text = "", author = "", work = ""): Sample {
    const id = this.#nextId++;
    name ||= `Text ${id}`;
    return { id, name, author, work: work || name, text, on: true };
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
      this.#history = new History();
      // Older projects kept `slot` and `hidden` on each sample; they restart on the default.
      // Projects from before works take theirs from the text names.
      const works = worksOf(p.samples.map((s) => s.name));
      this.samples = p.samples.map(({ id, name, author, work, text, on }, i) => ({
        id,
        name,
        author,
        work: work ?? works[i],
        text,
        on,
      }));
      this.radar = p.radar ?? null;
      this.hidden = p.hidden ?? [];
      this.aliases = p.aliases ?? {};
      this.colors = p.colors ?? {};
      this.selId = p.selId;
      this.#stored = true;
      this.saveStatus = "saved";
    } else this.missing = this.asked;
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

  // Every change to the list is one undoable step with a toast naming it. Rows changed in `fn`
  // are recorded by id, so undoing it leaves edits made to other texts meanwhile alone.
  change = (label: string, fn: () => void) => {
    if (this.fresh.length) this.fresh = [];
    const before = $state.snapshot(this.samples);
    const x0 = this.#extra();
    fn();
    const d = diff(before, $state.snapshot(this.samples));
    const x1 = this.#extra();
    if (!d.before.size && JSON.stringify(x0) === JSON.stringify(x1)) return;
    this.#history.push({ label, ...d, extra: [x0, x1] });
    this.say(label, [{ label: "Undo", run: this.undo }]);
  };
  #extra = (): Extra => ({
    radar: $state.snapshot(this.radar),
    hidden: $state.snapshot(this.hidden),
    aliases: $state.snapshot(this.aliases),
    colors: $state.snapshot(this.colors),
  });
  undo = () => this.#step(this.#history.undo(), 0);
  redo = () => this.#step(this.#history.redo(), 1);
  #step(s: Step<Sample, Extra> | undefined, side: 0 | 1) {
    if (!s) return;
    if (this.fresh.length) this.fresh = [];
    const [to, from] = side ? [s.after, s.before] : [s.before, s.after];
    this.#holdOn(
      this.samples.filter((r) => to.get(r.id) && from.get(r.id)?.on !== to.get(r.id)!.on),
    );
    this.samples = apply(this.samples, to, s.at, from);
    ({
      radar: this.radar,
      hidden: this.hidden,
      aliases: this.aliases,
      colors: this.colors,
    } = s.extra[side]);
    const ids = new Set(this.samples.map((r) => r.id));
    if (this.picked.some((id) => !ids.has(id)))
      this.picked = this.picked.filter((id) => ids.has(id));
    if (!ids.has(this.selId)) {
      this.selId = this.samples[0]?.id ?? 0;
      this.drawerOpen = false;
    }
    this.say(side ? `Redone: ${s.label}` : `Undone: ${s.label}`, [
      side ? { label: "Undo", run: this.undo } : { label: "Redo", run: this.redo },
    ]);
  }

  // Keeps the analysis on these texts' current `on` until switching pauses.
  #holdOn(rows: Sample[]) {
    if (!rows.length) return;
    const held = new Map(this.#heldOn);
    for (const s of rows) if (!held.has(s.id)) held.set(s.id, s.on);
    this.#heldOn = held;
    clearTimeout(this.#heldTimer);
    this.#heldTimer = setTimeout(() => (this.#heldOn = new Map()), SETTLE_ON_MS);
  }

  say = (text: string, actions: ToastAction[] = []) => {
    clearTimeout(this.#toastTimer);
    this.toast = { text, actions };
    this.#toastTimer = setTimeout(() => (this.toast = null), TOAST_MS);
  };

  // Texts in or out of the analysis. The list shows the switch at once; the analysis catches up
  // SETTLE_ON_MS after the last switch.
  setOn = (ids: number[], on: boolean) => {
    const set = new Set(ids);
    const moved = this.samples.filter((s) => set.has(s.id) && s.on !== on);
    if (!moved.length) return;
    const authors = [...new Set(moved.map((s) => s.author.trim()))];
    const whole =
      authors.length === 1 &&
      authors[0] &&
      this.samples.every((s) => s.author.trim() !== authors[0] || set.has(s.id));
    const what =
      moved.length === 1
        ? moved[0].name
        : whole
          ? `${authors[0]} (${plural(moved.length, "text")})`
          : plural(moved.length, "text");
    const label = `${on ? "Brought back" : "Set aside"} ${what}`;
    const known = () =>
      new Set(this.samples.filter((s) => s.on && s.author.trim()).map((s) => s.author.trim())).size;
    const was = known();
    this.change(label, () => {
      this.#holdOn(moved);
      this.samples = this.samples.map((s) => (set.has(s.id) ? { ...s, on } : s));
    });
    const now = known();
    if (was >= 2 && now < 2)
      this.say(
        `${label}. ${now ? "Only one author is left" : "No authors are left"}, so comparisons will pause.`,
        [{ label: "Undo", run: this.undo }],
      );
  };

  // Gives texts an author ("" for none). An author left with no texts hands its radar entry and
  // open rows to the new one.
  relabel = (ids: number[], author: string) => {
    const to = author.trim();
    const set = new Set(ids);
    const moved = this.samples.filter((s) => set.has(s.id) && s.author.trim() !== to);
    if (!moved.length) return;
    const emptied = [...new Set(moved.map((s) => s.author.trim()))].filter(
      (a) => a && !this.samples.some((s) => !set.has(s.id) && s.author.trim() === a),
    );
    const what = moved.length === 1 ? moved[0].name : plural(moved.length, "text");
    this.change(`Moved ${what} to ${to || "No author"}`, () => {
      this.samples = this.samples.map((s) =>
        set.has(s.id) && s.author.trim() !== to ? { ...s, author: to } : s,
      );
      if (to) for (const a of emptied) this.#moveKeys(a, to);
    });
  };

  // Renaming to an author that exists merges the two.
  renameAuthor = (from: string, to: string) => {
    to = to.trim();
    if (!from || !to || to === from) return;
    const merge = this.authors.includes(to);
    this.change(merge ? `Merged ${from} into ${to}` : `Renamed ${from} to ${to}`, () => {
      this.samples = this.samples.map((s) => (s.author.trim() === from ? { ...s, author: to } : s));
      this.#moveKeys(from, to);
    });
  };

  #moveKeys(from: string, to: string) {
    const a = (k: string) => (k === `a:${from}` ? `a:${to}` : k);
    if (this.radar?.some((e) => e.key === `a:${from}`))
      this.radar = this.radar.some((e) => e.key === `a:${to}`)
        ? this.radar.filter((e) => e.key !== `a:${from}`)
        : this.radar.map((e) => ({ ...e, key: a(e.key) }));
    if (this.hidden.includes(`a:${from}`)) this.hidden = [...new Set(this.hidden.map(a))];
    if (from in this.colors) {
      const { [from]: i, ...rest } = this.colors;
      this.colors = to in rest ? rest : { ...rest, [to]: i };
    }
    const flips = Object.entries(this.open);
    if (flips.some(([k]) => k === `a:${from}` || k.startsWith(`w:${from}/`))) {
      const open: Record<string, boolean> = {};
      for (const [k, v] of flips) {
        const moved =
          k === `a:${from}`
            ? `a:${to}`
            : k.startsWith(`w:${from}/`)
              ? `w:${to}/${k.slice(from.length + 3)}`
              : k;
        if (!(moved in open) || moved === k) open[moved] = v;
      }
      this.open = open;
    }
  }

  removeMany = (ids: number[]) => {
    const set = new Set(ids);
    const gone = this.samples.filter((s) => set.has(s.id));
    if (!gone.length) return;
    this.change(`Removed ${gone.length === 1 ? gone[0].name : plural(gone.length, "text")}`, () =>
      this.#drop(set),
    );
  };
  remove = (id: number) => this.removeMany([id]);

  #drop(set: Set<number>) {
    const i = this.samples.findIndex((s) => s.id === this.selId);
    this.samples = this.samples.filter((s) => !set.has(s.id));
    // Ids are reused after a reload, so a stale key would attach to a new sample.
    const stale = (k: string) => k.startsWith("s:") && set.has(+k.slice(2));
    if (this.radar?.some((e) => stale(e.key))) this.radar = this.radar.filter((e) => !stale(e.key));
    if (this.hidden.some(stale)) this.hidden = this.hidden.filter((k) => !stale(k));
    if (this.picked.some((id) => set.has(id)))
      this.picked = this.picked.filter((id) => !set.has(id));
    if (set.has(this.selId)) {
      this.selId = this.samples[Math.min(i, this.samples.length - 1)]?.id ?? 0;
      // The drawer was on this text; closing beats silently showing its neighbour.
      this.drawerOpen = false;
    }
  }

  // Selection, for acting on many texts at once; separate from the one focused text (selId).
  #picked = $derived(new Set(this.picked));
  isPicked = (id: number) => this.#picked.has(id);
  inView = (s: Pick<Sample, "on">) => this.view === "all" || s.on === (this.view === "on");
  // Text rows on screen, in list order.
  #shownIds = () =>
    this.groups.flatMap((g) =>
      this.isOpen(`a:${g.author}`)
        ? g.works.flatMap((w) =>
            w.rows.length < 2 || g.works.length < 2 || this.isOpen(`w:${g.author}/${w.work}`)
              ? w.rows.filter((r) => this.inView(r.s)).map((r) => r.s.id)
              : [],
          )
        : [],
    );
  pick = (id: number, mode: "toggle" | "range" | "only") => {
    if (mode === "only") this.picked = [id];
    else if (mode === "range") {
      const ids = this.#shownIds();
      const a = ids.indexOf(this.#anchor),
        b = ids.indexOf(id);
      if (a < 0 || b < 0) this.picked = [...this.#picked, id];
      else
        this.picked = [
          ...new Set([...this.picked, ...ids.slice(Math.min(a, b), Math.max(a, b) + 1)]),
        ];
    } else
      this.picked = this.#picked.has(id)
        ? this.picked.filter((x) => x !== id)
        : [...this.picked, id];
    this.#anchor = id;
  };
  pickMany = (ids: number[], on: boolean) => {
    const next = new Set(this.picked);
    for (const id of ids)
      if (on) next.add(id);
      else next.delete(id);
    this.picked = [...next];
  };
  pickAll = () => (this.picked = this.samples.filter(this.inView).map((s) => s.id));
  clearPicked = () => {
    if (this.picked.length) this.picked = [];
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

  #context = (split: boolean) => ({
    authors: this.authors,
    aliases: this.aliases,
    existing: new Set(this.samples.map((s) => fingerprint(s.text))),
    split,
  });

  // Adds dropped or reviewed files as one undo step. `author` (even "") labels every text.
  // `learned` voice matches are remembered in the same undo step.
  addIncoming = (
    items: Adding[],
    opts: { author?: string; on?: boolean } = {},
    learned: Record<string, string> = {},
  ) => {
    const plan = planAdd(items, this.#context(true).existing, opts);
    const text = addMessage(plan, opts.author);
    const n = plan.pieces.length;
    const learn = () => {
      if (Object.keys(learned).length) this.aliases = { ...this.aliases, ...learned };
    };
    if (!n) return (learn(), this.say(text));
    let added: Sample[] = [];
    this.change(`Added ${plural(n, "text")}`, () => {
      learn();
      // An untouched empty text (+ Add text, then a drop) gives way to the files.
      const blank = this.samples.filter((s) => !s.text.trim() && /^Text \d+$/.test(s.name));
      if (blank.length) this.#drop(new Set(blank.map((s) => s.id)));
      added = plan.pieces.map((p) => ({
        ...this.#make(p.name, p.text, p.author, p.work),
        on: p.on,
      }));
      this.samples = [...this.samples, ...added];
      this.#joinRadar(added);
      this.fresh = added.map((s) => s.id);
      if (!this.current) this.selId = added[0].id;
      const shut = [...new Set(added.map((s) => `a:${s.author}`))].filter((k) => !this.isOpen(k));
      if (shut.length)
        this.open = { ...this.open, ...Object.fromEntries(shut.map((k) => [k, true])) };
    });
    if (added.some((s) => !this.inView(s))) this.setView("all");
    // Size-split files can go back in whole; marker files keep their `---` lines in `whole`.
    const whole = items.map((it) =>
      !it.skipped && !it.voices.length && it.pieces.length > 1
        ? { ...it, pieces: [{ ...it.pieces[0], name: it.work, text: it.whole }] }
        : it,
    );
    this.say(text, [
      ...(plan.split
        ? [{ label: "Keep them whole", run: () => (this.undo(), this.addIncoming(whole, opts)) }]
        : []),
      { label: "Undo", run: this.undo },
    ]);
  };

  // A drop or the file picker: adds straight away, or opens the review.
  readDrop = async (
    from: DataTransfer | FileList,
    { review, ...opts }: { author?: string; on?: boolean; review: boolean },
  ) => {
    if (this.taken) return;
    // Drops can overlap; only the latest one shows its progress and clears it.
    const job = ++this.#readJob;
    // collectFiles takes the DataTransfer's entries before it first awaits.
    const collecting = collectFiles(from, (done, total) => {
      if (total > 1 && job === this.#readJob) this.reading = { done, total };
    });
    let collected: Collected[];
    try {
      collected = await collecting;
    } finally {
      if (job === this.#readJob) this.reading = null;
    }
    if (!collected.length) return;
    if (review) this.#openReview(collected, opts.on ?? true);
    else this.addIncoming(readAll(collected, this.#context(true)), opts);
  };

  #readJob = 0;

  // Opens the review, or adds these files to the one already open, keeping its choices.
  #openReview(collected: Collected[], on: boolean) {
    const r = this.review;
    const taken = new Set(r?.collected.map((c) => c.path));
    collected = collected.map((c) => ({ ...c, path: uniquePath(c.path, taken) }));
    const ctx = this.#context(r?.split ?? true);
    const items = readAll(collected, ctx);
    // Voices that name an author go to it; the rest stay works by the file's author.
    const voices: Record<string, VoiceTo> = { ...r?.voices };
    for (const v of new Set(items.flatMap((it) => it.voices))) {
      const author = matchAuthor(v, ctx).author;
      voices[v] ??= author ? { author } : "work";
    }
    this.clearPicked();
    if (!r) {
      this.review = { collected, items, on, split: true, remember: true, rows: {}, voices };
      return;
    }
    const rows = { ...r.rows };
    if (on !== r.on) for (const c of collected) rows[c.path] = { on };
    this.review = {
      ...r,
      collected: [...r.collected, ...collected],
      items: [...r.items, ...items],
      rows,
      voices,
    };
  }

  setReview = (patch: Partial<Pick<Review, "rows" | "voices" | "remember">>) => {
    if (this.review) this.review = { ...this.review, ...patch };
  };

  setReviewSplit = (split: boolean) => {
    if (!this.review) return;
    const items = readAll(this.review.collected, this.#context(split));
    this.review = { ...this.review, items, split };
  };

  // The review's files as they will be added.
  reviewItems = (r: Review): Adding[] => applyReview(r.items, r.rows, r.voices, r.on);

  addReview = () => {
    const r = this.review && $state.snapshot(this.review);
    if (!r) return;
    const learned = Object.entries(r.voices).flatMap(([v, to]) =>
      r.remember &&
      typeof to === "object" &&
      to.author &&
      to.author.toLowerCase() !== v.toLowerCase()
        ? [[v, to.author]]
        : [],
    );
    this.review = null;
    this.addIncoming(this.reviewItems(r), {}, Object.fromEntries(learned));
  };

  // Pasted on the list: one text with no author, named from its first line, its author cell open.
  addPasted = (text: string) => {
    text = text.trim();
    if (!text) return;
    const line = text.split("\n", 1)[0].trim();
    const s = this.#make(line.length > 60 ? `${line.slice(0, 59).trimEnd()}…` : line, text);
    this.change(`Added ${s.name}`, () => {
      this.samples = [...this.samples, s];
      this.#joinRadar([s]);
      this.fresh = [s.id];
      this.selId = s.id;
    });
    if (this.view === "off") this.setView("all");
    if (!this.isOpen("a:")) this.open = { ...this.open, "a:": true };
    this.editAuthorId = s.id;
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
    const { author, id, name } = s;
    // A text alone in its work (a new one, say) names the work its pieces share.
    const alone = !this.samples.some(
      (x) => x.id !== id && x.work === s.work && x.author.trim() === author.trim(),
    );
    const work = alone ? name : s.work;
    this.change(`Split ${name} into ${plural(pieces.length, "text")}`, () => {
      const i = this.samples.findIndex((x) => x.id === id);
      const open = this.drawerOpen;
      const wasSel = this.selId === id;
      this.#drop(new Set([id]));
      const added = pieces.map((p) => this.#make(p.label, p.text, author, work));
      this.samples = [...this.samples.slice(0, i), ...added, ...this.samples.slice(i)];
      this.#joinRadar(added);
      if (wasSel) {
        this.selId = added[0].id;
        this.drawerOpen = open; // stays on the first piece
      }
    });
  }

  #authorsWas: string[] | undefined;
  authors = $derived.by(
    () =>
      (this.#authorsWas = keep(
        this.#authorsWas,
        [...new Set(this.samples.map((s) => s.author.trim()).filter(Boolean))],
        (a, b) => a === b,
      )),
  );
  // One colour per author for the whole app, so every chart agrees: the user's picks, then the
  // rest most words first (colors.ts). Texts with no author take the series no author holds where
  // they need a colour (the radar and flags); dot charts draw them as hollow rings instead.
  #unauthoredWas: number[] | undefined;
  #unauthored = $derived.by(
    () =>
      (this.#unauthoredWas = keep(
        this.#unauthoredWas,
        this.samples.filter((s) => !s.author.trim()).map((s) => s.id),
        (a, b) => a === b,
      )),
  );
  #series = $derived.by(() => {
    const words = new Map<string, number>();
    for (const e of this.measured) {
      const a = e.author.trim();
      if (a) words.set(a, (words.get(a) ?? 0) + e.m.words);
    }
    // A stable sort: equal counts keep project order.
    const order = [...this.authors].sort((a, b) => (words.get(b) ?? 0) - (words.get(a) ?? 0));
    return assignSeries(order, this.colors);
  });
  // The author holding each series, for the colour picker.
  holders = $derived.by(() => {
    const out: (string | undefined)[] = Array(SERIES);
    for (const [a, i] of this.#series.byAuthor) if (i >= 0) out[i] = a;
    return out;
  });
  colorOf = (author: string) => seriesColor(this.#series.byAuthor.get(author) ?? -1);
  colorOfSample = (s: Pick<Sample, "id" | "author">) =>
    s.author.trim()
      ? this.colorOf(s.author.trim())
      : seriesColor(this.#series.free[this.#unauthored.indexOf(s.id)] ?? -1);
  seriesOf = (author: string) => this.#series.byAuthor.get(author) ?? -1;
  colorsPicked = $derived(this.authors.some((a) => this.colors[a] !== undefined));
  // `i`: a series, -1 for no colour, null for automatic. A series another author holds is taken
  // from them, leaving them with no colour.
  pickColor = (author: string, i: number | null) => {
    const holder = i !== null && i >= 0 ? this.holders[i] : undefined;
    const label =
      i === null
        ? `${author}'s colour back to automatic`
        : i < 0
          ? `Took ${author}'s colour away`
          : holder && holder !== author
            ? `Gave ${holder}'s colour to ${author}`
            : `Coloured ${author}`;
    this.change(label, () => {
      this.colors = pickSeries(this.colors, author, i, holder);
    });
  };
  resetColors = () =>
    this.change("Colours back to automatic", () => {
      this.colors = {};
    });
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

  // What the analysis reads of each text: its settled text and settled `on`. The same array
  // while those are unchanged, so a switch or a work change doesn't recompute anything.
  #inputsWas: Pick<Sample, "id" | "name" | "author" | "text" | "on">[] | undefined;
  #inputs = $derived.by(() => {
    const held = this.#heldOn;
    const next = this.samples.map((s) => ({
      id: s.id,
      name: s.name,
      author: s.author,
      text: this.#settled.get(s.id) ?? s.text,
      on: held.get(s.id) ?? s.on,
    }));
    return (this.#inputsWas = keep(this.#inputsWas, next, sameFields));
  });

  // Keyed by text, so an edit re-measures only the sample whose text changed.
  // Counts are kept so an author mean pools them instead of re-measuring the joined texts.
  #measureCache = new Map<string, { c: Counts; m: Measured }>();
  measured = $derived.by(() => {
    const next = new Map<string, { c: Counts; m: Measured }>();
    const out = this.#inputs.map((s) => {
      let r = this.#measureCache.get(s.text);
      if (!r) {
        const c = count(s.text);
        r = { c, m: values(c) };
      }
      next.set(s.text, r);
      return { ...s, ...r };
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
    words: (e) => e.m.words,
  };
  // Author › work › text. `e` is what the analysis sees, `s` the stored text (its live `on`).
  // Sorting orders texts within each work; authors and works keep project order.
  groups = $derived.by(() => {
    const rows = this.measured.map((e, i) => {
      const s = this.samples[i];
      return { e, s, author: s.author.trim(), work: s.work };
    });
    const groups = groupRows(rows);
    if (!this.sort) return groups;
    const { key, dir } = this.sort;
    const v = this.#sortValue[key];
    for (const g of groups)
      for (const w of g.works)
        w.rows.sort((a, b) => {
          const x = v(a.e),
            y = v(b.e);
          return (
            dir * (typeof x === "number" ? x - (y as number) : collator.compare(x, y as string))
          );
        });
    return groups;
  });
  isOpen = (key: string) => this.open[key] ?? this.samples.length <= OPEN_TEXTS;
  // Collapsing a group or switching the chips drops the selected texts it hides, so the bar never
  // acts on texts out of sight.
  toggleOpen = (key: string) => {
    const closing = this.isOpen(key);
    this.open = { ...this.open, [key]: !closing };
    if (!closing) return;
    const under = (r: { author: string; work: string }) =>
      key === `a:${r.author}` || key === `w:${r.author}/${r.work}`;
    const hide = new Set(
      this.groups
        .flatMap((g) => g.works.flatMap((w) => w.rows))
        .filter(under)
        .map((r) => r.s.id),
    );
    if (this.picked.some((id) => hide.has(id)))
      this.picked = this.picked.filter((id) => !hide.has(id));
  };
  setView = (view: typeof this.view) => {
    this.view = view;
    const shown = new Set(this.samples.filter(this.inView).map((s) => s.id));
    if (this.picked.some((id) => !shown.has(id)))
      this.picked = this.picked.filter((id) => shown.has(id));
  };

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
  swatch = (s: Pick<Sample, "id" | "author">) =>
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
    for (const { author, text, on, name } of this.#inputs) {
      const a = author.trim();
      if (!on || !a || !text.trim()) continue;
      const toks = this.#tokenCache.get(text) ?? tokens(text);
      next.set(text, toks);
      byAuthor.set(a, [...(byAuthor.get(a) ?? []), { label: name, toks }]);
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
