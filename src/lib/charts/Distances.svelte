<script lang="ts">
  import { nearestFew, zs, type KnownText, type Model, type Tested } from "../attribution";
  import { cosineDelta } from "../reference";
  import ChartCard from "../ui/ChartCard.svelte";
  import Swatch from "../ui/Swatch.svelte";

  type Props = {
    model: Model;
    known: KnownText[];
    tested: Tested[];
    colorOf: (author: string) => string;
    // Authors with one text: the result leans on the reference corpus.
    thin?: string[];
  };
  let { model, known, tested, colorOf, thin = [] }: Props = $props();

  const texts = $derived([
    ...tested.map((t) => ({ key: `t${t.id}`, label: t.label, author: "", z: zs(model, t.c) })),
    ...known.map((t, i) => ({ key: `k${i}`, label: t.label, author: t.author, z: zs(model, t) })),
  ]);
  const d = $derived(texts.map((a) => texts.map((b) => (a === b ? 0 : (cosineDelta(a.z, b.z) ?? 1)))));
  // Past FULL texts the n × n grid swamps the page (190 texts: 145,000 elements), so each text
  // lists its NEAR nearest instead.
  const FULL = 80;
  const NEAR = 5;
  const nearby = $derived(texts.length > FULL ? nearestFew(d, NEAR) : null);
  const off = $derived(nearby ? nearby.flat().map((x) => x.v) : d.flatMap((r, i) => r.filter((_, j) => j !== i)));
  const lo = $derived(Math.min(...off));
  const hi = $derived(Math.max(...off));
  // Shading runs from the furthest pair (none) to the closest (full).
  const shade = (v: number) => Math.round(((hi - v) / (hi - lo || 1)) * 80);
  const pairs = $derived(
    texts.flatMap((_, i) => texts.slice(i + 1).map((_, k) => ({ i, j: i + 1 + k, v: d[i][i + 1 + k] }))),
  );
  const fmt = (v: number) => v.toFixed(2);

  const takeaway = $derived.by(() => {
    const near = (i: number) => {
      const j = d[i].reduce((b, v, k) => (k !== i && (b < 0 || v < d[i][b]) ? k : b), -1);
      const t = texts[j];
      return `${texts[i].label} sits closest to ${t.label}${t.author ? ` (${t.author})` : ""}`;
    };
    if (tested.length && known.length) return `${tested.map((_, i) => near(i)).join("; ")}.`;
    const lo = pairs.reduce((a, b) => (b.v < a.v ? b : a));
    const hi = pairs.reduce((a, b) => (b.v > a.v ? b : a));
    return pairs.length === 1
      ? `${texts[0].label} and ${texts[1].label} are ${fmt(lo.v)} apart, where 0 is the same mix of words and 1 unrelated.`
      : `${texts[lo.i].label} and ${texts[lo.j].label} are the closest pair (${fmt(lo.v)}); ${texts[hi.i].label} and ${texts[hi.j].label} the furthest (${fmt(hi.v)}).`;
  });
  const authors = $derived([...new Set(known.map((t) => t.author))]);
</script>

<ChartCard
  id="distances-title"
  title="Distances between texts"
  {takeaway}
  provisional={thin.length > 0}
  missing={texts.length < 2 ? "Needs a second text to measure how far apart they are." : null}
>
  <div class="scroll">
    {#if nearby}
      <table class="grid nearby" aria-label="Each text's {NEAR} nearest texts by Cosine Delta; lower is closer.">
        <thead>
          <tr><th scope="col">Text</th><th scope="col" colspan={NEAR}>Nearest, closest first</th></tr>
        </thead>
        <tbody>
          {#each texts as a, i (a.key)}
            <tr>
              <th scope="row">
                <Swatch
                  color={a.author ? colorOf(a.author) : undefined}
                  hollow={!a.author}
                  dashed={thin.includes(a.author)}
                />
                {a.label}
              </th>
              {#each nearby[i] as { j, v } (j)}
                {@const b = texts[j]}
                <td style:--shade="{shade(v)}%" title="{a.label} to {b.label}: {fmt(v)}">
                  <Swatch
                    color={b.author ? colorOf(b.author) : undefined}
                    hollow={!b.author}
                    dashed={thin.includes(b.author)}
                  />
                  {b.label} <span class="v">{fmt(v)}</span>
                </td>
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
    {:else}
      <table class="grid" aria-label="Cosine Delta between every pair of texts; lower is closer.">
        <thead>
          <tr>
            <td></td>
            {#each texts as t (t.key)}<th scope="col"><span>{t.label}</span></th>{/each}
          </tr>
        </thead>
        <tbody>
          {#each texts as a, i (a.key)}
            <tr>
              <th scope="row">
                <Swatch
                  color={a.author ? colorOf(a.author) : undefined}
                  hollow={!a.author}
                  dashed={thin.includes(a.author)}
                />
                {a.label}
              </th>
              {#each texts as b, j (b.key)}
                <td
                  class:self={i === j}
                  style:--shade="{shade(d[i][j])}%"
                  title={i === j ? undefined : `${a.label} to ${b.label}: ${fmt(d[i][j])}`}
                  ><span class="visually-hidden">{i === j ? "—" : fmt(d[i][j])}</span></td
                >
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  </div>
  {#snippet legend()}
    {#each authors as a (a)}<span
        ><Swatch color={colorOf(a)} dashed={thin.includes(a)} /> {a}</span
      >{/each}
    {#if tested.length}<span><Swatch hollow /> No author</span>{/if}
    <span class="unit">Stronger shading is closer.</span>
  {/snippet}
  {#snippet numbers()}
    {#if nearby}
      <table>
        <caption>Each text's {NEAR} nearest by Cosine Delta, closest first; lower is closer.</caption>
        <thead><tr><th scope="col">Text</th><th scope="col" colspan={NEAR}>Nearest</th></tr></thead>
        <tbody>
          {#each texts as a, i (a.key)}
            <tr>
              <th scope="row">{a.label}</th>
              {#each nearby[i] as { j, v } (j)}<td>{texts[j].label} ({v.toFixed(3)})</td>{/each}
            </tr>
          {/each}
        </tbody>
      </table>
    {:else}
      <table>
        <caption>Cosine Delta for every pair, closest first; lower is closer.</caption>
        <thead><tr><th scope="col">Text</th><th scope="col">Text</th><th scope="col">Distance</th></tr></thead>
        <tbody>
          {#each [...pairs].sort((a, b) => a.v - b.v) as q (`${q.i}-${q.j}`)}
            <tr>
              <th scope="row">{texts[q.i].label}</th><td>{texts[q.j].label}</td><td>{q.v.toFixed(3)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  {/snippet}
  {#snippet howTo()}
    <p>
      Cosine Delta between each pair of texts over {model.mean.length} common words: each word's rate
      per 1,000 words is scored in standard deviations from
      {model.baseline === "batch"
        ? "your known texts' own mean and spread (the baseline)"
        : "the reference corpus, 135 chunks of five kinds of writing (the baseline)"}, and two texts
      are close when they over- and under-use the same words. 0 is the same profile, 1 unrelated, 2
      opposite. Shading runs from the furthest pair here (none) to the closest (strongest).
      {#if nearby}With more than {FULL} texts each row lists only that text's {NEAR} nearest,
        and shading runs over the distances shown.{/if}
    </p>
  {/snippet}
</ChartCard>

<style>
  .grid {
    width: auto;
    border-collapse: separate;
    border-spacing: var(--border-width);
  }

  .grid thead th {
    vertical-align: bottom;
    padding: 0;
  }

  .grid thead span {
    writing-mode: vertical-rl;
    transform: rotate(180deg);
    font-size: var(--text-xs);
    font-weight: normal;
    white-space: nowrap;
  }

  .grid tbody th {
    padding-block: 0;
    font-size: var(--text-xs);
    font-weight: normal;
    white-space: nowrap;
    text-align: left;
  }

  .grid td {
    inline-size: var(--space-5);
    block-size: var(--space-5);
    min-inline-size: var(--space-5);
    padding: 0;
    background: color-mix(in oklab, var(--color-text) var(--shade), var(--color-surface));
  }

  .nearby td {
    inline-size: auto;
    padding-inline-end: var(--space-3);
    background: none;
    text-align: left;
    font-size: var(--text-xs);
    white-space: nowrap;
  }

  .nearby th {
    text-align: left;
  }

  .nearby td::before {
    content: "";
    display: inline-block;
    margin-inline-end: var(--space-1);
    inline-size: var(--space-3);
    block-size: var(--space-3);
    vertical-align: middle;
    background: color-mix(in oklab, var(--color-text) var(--shade), var(--color-surface));
  }

  .nearby .v {
    color: var(--color-text-muted);
    font-variant-numeric: tabular-nums;
  }

  .grid td.self {
    background: none;
    outline: var(--border-width) solid var(--color-border);
    outline-offset: calc(-1 * var(--border-width));
  }
</style>
