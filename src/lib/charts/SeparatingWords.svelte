<script lang="ts">
  import { markers, rates, type KnownText, type Model, type Tested } from "../attribution";
  import ChartCard from "../ui/ChartCard.svelte";
  import Swatch from "../ui/Swatch.svelte";

  type Props = {
    model: Model;
    vocab: string[];
    known: KnownText[];
    tested: Tested[];
    colorOf: (author: string) => string;
    thin?: string[];
  };
  let { model, vocab, known, tested, colorOf, thin = [] }: Props = $props();

  const MARKERS = 15;
  const authors = $derived(model.authors);
  // Each author's mean rate per 1,000 words, word by word.
  const authorRates = $derived(
    authors.map((a) => {
      const rs = known.filter((p) => p.author === a).map(rates);
      return rs[0].map((_, j) => rs.reduce((s, r) => s + r[j], 0) / rs.length);
    }),
  );
  const own = $derived(tested.map((t) => rates(t.c)));
  const rows = $derived(markers(model, MARKERS));
  const radius = (v: number, max: number) => (max ? Math.sqrt(v / max) * 11 : 0);
  const fmt = (v: number) => v.toFixed(1);

  const takeaway = $derived.by(() => {
    const j = rows[0];
    const by = authors.map((a, k) => ({ a, r: authorRates[k][j] })).sort((x, y) => y.r - x.r);
    const hi = by[0];
    const lo = by.at(-1)!;
    return `“${vocab[j]}” separates them most: ${hi.a} uses it ${fmt(hi.r)} times per 1,000 words, ${lo.a} ${fmt(lo.r)}.`;
  });
</script>

{#snippet dot(r: number, max: number, color: string | null, dashed = false)}
  <svg viewBox="-12 -12 24 24" role="img" aria-label="{fmt(r)} per 1,000 words">
    <circle class:hollow={!color} class:dashed style:--c={color} r={radius(r, max)}
      ><title>{fmt(r)} per 1,000 words</title></circle
    >
  </svg>
{/snippet}

<ChartCard
  id="markers-title"
  title="Words that separate the authors"
  {takeaway}
  provisional={thin.length > 0}
>
  <div class="scroll">
    <table class="dots">
      <thead>
        <tr>
          <th scope="col">Word</th>
          {#each authors as a (a)}<th scope="col">{a}</th>{/each}
          {#each tested as t (t.id)}<th scope="col">{t.label}</th>{/each}
        </tr>
      </thead>
      <tbody>
        {#each rows as j (j)}
          {@const max = Math.max(...authorRates.map((r) => r[j]), ...own.map((r) => r[j]))}
          <tr>
            <th scope="row">{vocab[j]}</th>
            {#each authorRates as r, k (k)}<td>{@render dot(r[j], max, colorOf(authors[k]), thin.includes(authors[k]))}</td>{/each}
            {#each own as r, k (k)}<td>{@render dot(r[j], max, null)}</td>{/each}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  {#snippet legend()}
    {#each authors as a (a)}<span
        ><Swatch color={colorOf(a)} dashed={thin.includes(a)} /> {a} mean</span
      >{/each}
    <span><Swatch hollow /> No author</span>
  {/snippet}
  {#snippet numbers()}
    <table>
      <caption>Rate per 1,000 words.</caption>
      <thead>
        <tr>
          <th scope="col">Word</th>
          {#each authors as a (a)}<th scope="col">{a} mean</th>{/each}
          {#each tested as t (t.id)}<th scope="col">{t.label}</th>{/each}
        </tr>
      </thead>
      <tbody>
        {#each rows as j (j)}
          <tr>
            <th scope="row">{vocab[j]}</th>
            {#each authorRates as r, k (k)}<td>{r[j].toFixed(2)}</td>{/each}
            {#each own as r, k (k)}<td>{r[j].toFixed(2)}</td>{/each}
          </tr>
        {/each}
      </tbody>
    </table>
  {/snippet}
  {#snippet howTo()}
    <p>
      The {MARKERS} words whose rates differ most between the authors' known texts, measured in
      standard deviations from {model.baseline === "batch"
        ? "your known texts' own mean and spread (the baseline)"
        : "the reference corpus, 135 chunks of five kinds of writing (the baseline), since an author with one text has no spread of its own"}. Circle area is the rate per 1,000
      words, scaled within each row; hover for the number.
    </p>
  {/snippet}
</ChartCard>

<style>
  .dots th,
  .dots td {
    text-align: center;
    padding: var(--space-1) var(--space-2);
  }

  .dots th:first-child {
    text-align: left;
  }

  .dots svg {
    display: block;
    width: var(--space-5);
    margin: 0 auto;
  }

  circle {
    fill: var(--c);
    fill-opacity: 0.85;
  }

  circle.dashed {
    fill-opacity: 0.35;
    stroke: var(--c);
    stroke-dasharray: 2 1.5;
    vector-effect: non-scaling-stroke;
  }

  circle.hollow {
    fill: none;
    stroke: var(--color-text);
    stroke-width: var(--chart-stroke);
    vector-effect: non-scaling-stroke;
  }
</style>
