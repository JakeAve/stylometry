<script lang="ts">
  import { rolling, tokens, type Model, type Tested } from "../attribution";
  import ChartCard from "../ui/ChartCard.svelte";
  import Swatch from "../ui/Swatch.svelte";

  type Props = {
    model: Model;
    vocab: string[];
    tested: Tested[];
    colorOf: (author: string) => string;
    thin?: string[];
  };
  let { model, vocab, tested, colorOf, thin = [] }: Props = $props();

  // Window and step in words; a strip needs at least two windows.
  const WINDOW = 1000;
  const STEP = 250;
  const MIN_WORDS = WINDOW + STEP;
  const STRIP = 28;
  // Drawn at the figure's own width, so one unit is one CSS pixel and labels keep their size.
  let box = $state(600);
  // Before layout (or while hidden) the box measures 0; keep the geometry positive.
  const W = $derived(Math.max(box, 360));
  const LEFT = 120;

  // Tokens per text, kept across edits to other texts.
  let tokCache = new Map<string, string[]>();
  const rolls = $derived.by(() => {
    const next = new Map<string, string[]>();
    const out = tested
      .map((t) => {
        const toks = tokCache.get(t.text) ?? tokens(t.text);
        next.set(t.text, toks);
        return { ...t, words: toks.length, windows: rolling(model, toks, vocab, WINDOW, STEP) };
      })
      .filter((r) => r.windows.length > 1);
    tokCache = next;
    return out;
  });
  const authors = $derived(
    model.authors.filter((a) => rolls.some((r) => r.windows.some((w) => w.nearest === a))),
  );
  // Each window is drawn over its middle `STEP` words, so neighbouring cells tile without overlap.
  const wx = (words: number, at: number) => LEFT + (at / words) * (W - LEFT - 10);
  const fmt = (v: number | null) => (v === null ? "—" : v.toFixed(2));

  const takeaway = $derived(
    rolls
      .map((r) => {
        const n = r.windows.filter((w) => w.nearest === r.best).length;
        return n === r.windows.length
          ? `every one of ${r.label}'s ${n} windows sits closer to ${r.best}`
          : `${n} of ${r.label}'s ${r.windows.length} windows sit closer to ${r.best}`;
      })
      .join("; ")
      .replace(/^./, (c) => c.toUpperCase()) + ".",
  );
</script>

<ChartCard
  id="rolling-title"
  title="Along each text"
  {takeaway}
  provisional={thin.length > 0}
  missing={rolls.length
    ? null
    : `Needs a text with no author of ${MIN_WORDS.toLocaleString()} words or more to follow along it.`}
>
  <div bind:clientWidth={box}>
    <svg
      viewBox="0 0 {W} {rolls.length * STRIP}"
      role="img"
      aria-label="Each text in {WINDOW}-word windows, coloured by the nearest author. {rolls
        .map((r) => `${r.label}: ${[...new Set(r.windows.map((w) => w.nearest))].join(', ')}`)
        .join('. ')}."
    >
      {#each rolls as r, i (r.id)}
        {@const y = i * STRIP + 4}
        <text class="row-label" x="0" y={y + (STRIP - 8) / 2}>{r.label}</text>
        <rect class="track" x={LEFT} {y} width={W - LEFT - 10} height={STRIP - 8} />
        {#each r.windows as w (w.start)}
          {@const x0 = wx(r.words, w.start + (WINDOW - STEP) / 2)}
          <rect
            class="cell"
            class:thin={thin.includes(w.nearest)}
            style:--c={colorOf(w.nearest)}
            x={x0}
            {y}
            width={wx(r.words, w.start + (WINDOW + STEP) / 2) - x0}
            height={STRIP - 8}
            ><title
              >Words {w.start + 1}–{w.end}: closer to {w.nearest} ({fmt(
                w.distances[model.authors.indexOf(w.nearest)],
              )})</title
            ></rect
          >
        {/each}
      {/each}
    </svg>
  </div>
  {#snippet legend()}
    {#each authors as a (a)}<span
        ><Swatch color={colorOf(a)} dashed={thin.includes(a)} /> {a}</span
      >{/each}
  {/snippet}
  {#snippet numbers()}
    <table>
      <caption>Windows nearest each author.</caption>
      <thead>
        <tr>
          <th scope="col">Text</th>
          <th scope="col">Words</th>
          {#each authors as a (a)}<th scope="col">{a}</th>{/each}
        </tr>
      </thead>
      <tbody>
        {#each rolls as r (r.id)}
          <tr>
            <th scope="row">{r.label}</th>
            <td>{r.words.toLocaleString()}</td>
            {#each authors as a (a)}<td>{r.windows.filter((w) => w.nearest === a).length}</td>{/each}
          </tr>
        {/each}
      </tbody>
    </table>
  {/snippet}
  {#snippet howTo()}
    <p>
      Rolling classification (Eder 2016): a {WINDOW.toLocaleString()}-word window slides along each
      text {STEP} words at a time, and each window goes to the author whose known texts are closest by
      Cosine Delta, as in the verdict, with words scored against {model.baseline === "batch"
        ? "your known texts' own mean and spread (the baseline)"
        : "the reference corpus, 135 chunks of five kinds of writing (the baseline), since an author with one text has no spread of its own"}. Each cell covers the
      middle {STEP} words of its window, so the first and last {(WINDOW - STEP) / 2} words of a text have
      no cell. A strip spans its whole text, whatever its length; hover a cell for its word range and
      distance. Only texts of {MIN_WORDS.toLocaleString()} words or more get a strip.
    </p>
    <p>
      A colour change suggests a change of hand, but {WINDOW.toLocaleString()} words is short for Delta,
      so isolated cells are noise more often than not.
    </p>
  {/snippet}
</ChartCard>

<style>
  svg {
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
  }

  .row-label {
    fill: var(--color-text);
    font-size: var(--text-xs);
    dominant-baseline: middle;
  }

  .track {
    fill: var(--color-border);
  }

  .cell {
    fill: var(--c);
  }

  .cell.thin {
    fill-opacity: 0.45;
    stroke: var(--c);
    stroke-dasharray: 3 2;
  }
</style>
