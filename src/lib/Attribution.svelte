<script lang="ts">
  import {
    distances,
    fit,
    leaveOneOut,
    markers,
    nearest,
    position,
    rates,
    wordCounts,
    type Candidates,
  } from "./attribution";

  type Props = { candidates: Candidates; texts: { id: number; label: string; slot: number; text: string }[] };
  let { candidates, texts }: Props = $props();

  const MARKERS = 15;
  // Strip plot geometry, in SVG units.
  const W = 600;
  const LEFT = 110;
  const ROW = 36;

  const model = $derived(fit(candidates.texts));
  const loo = $derived(leaveOneOut(candidates.texts));
  const authors = $derived(model.authors);

  // The strip plot's two ends; with more than two authors the reader picks them.
  let rightPick = $state("");
  let leftPick = $state("");
  const right = $derived(authors.includes(rightPick) ? rightPick : authors[0]);
  const left = $derived(
    authors.includes(leftPick) && leftPick !== right ? leftPick : authors.find((a) => a !== right)!,
  );
  const at = (c: Parameters<typeof position>[1]) =>
    position(model, c, authors.indexOf(right), authors.indexOf(left));

  // Counts per text, kept while the vocabulary is the same array; only current texts stay.
  let countCache = new Map<string, ReturnType<typeof wordCounts>>();
  let countVocab: string[] = [];

  const known = $derived(candidates.texts.map((p) => ({ ...p, x: at(p) })));
  const tested = $derived.by(() => {
    const fresh = countVocab === candidates.vocab;
    const next = new Map<string, ReturnType<typeof wordCounts>>();
    const out = texts.map((t) => {
      const c = (fresh ? countCache.get(t.text) : undefined) ?? wordCounts(t.text, candidates.vocab);
      next.set(t.text, c);
      // Samples off the radar have no series colour.
      const color = t.slot ? `var(--series-${t.slot})` : "var(--color-text)";
      return { ...t, color, c, x: at(c), d: distances(model, c), best: nearest(model, c) };
    });
    countCache = next;
    countVocab = candidates.vocab;
    return out;
  });
  // Labels step through four heights in left-to-right order, so close neighbours don't collide.
  const LEVELS = [-11, 11, -24, 24];
  const labelDy = $derived(
    new Map([...tested].sort((a, b) => a.x - b.x).map((t, i) => [t.id, LEVELS[i % 4]])),
  );
  const authorRates = $derived(
    authors.map((a) => {
      const rs = candidates.texts.filter((p) => p.author === a).map(rates);
      return rs[0].map((_, j) => rs.reduce((s, r) => s + r[j], 0) / rs.length);
    }),
  );
  const rows = $derived(markers(model, MARKERS));

  // Symmetric domain that fits every dot, at least ±0.5.
  const limit = $derived(
    Math.max(0.5, Math.ceil(Math.max(...[...known, ...tested].map((p) => Math.abs(p.x))) * 10) / 10),
  );
  const sx = (x: number) => LEFT + ((x + limit) / (2 * limit)) * (W - LEFT - 10);
  const testedY = $derived(authors.length * ROW + ROW);
  const height = $derived(testedY + ROW + 24);

  const fmt = (v: number | null) => (v === null ? "—" : v.toFixed(2));
  const radius = (v: number, max: number) => (max ? Math.sqrt(v / max) * 11 : 0);
</script>

<section aria-labelledby="verdict-title">
  <h3 id="verdict-title">Verdict</h3>
  <ul class="verdict">
    {#each tested as t (t.id)}
      <li><span class="key" style:--c={t.color}></span>{t.label} is closer to <strong>{t.best}</strong>.</li>
    {/each}
  </ul>
  <p class="hint">
    Track record: holding out one known text at a time, {loo.correct} of {loo.total} go back to the right
    author.
  </p>
  <details>
    <summary>Details</summary>
  <div class="scroll">
    <table>
      <caption>
        Cosine Delta to each author's known texts over their {candidates.vocab.length} most frequent
        words; lower is closer.
      </caption>
      <thead>
        <tr>
          <th scope="col">Text</th>
          {#each authors as a (a)}<th scope="col">to {a}</th>{/each}
          <th scope="col">Closer to</th>
        </tr>
      </thead>
      <tbody>
        {#each tested as t (t.id)}
          <tr>
            <th scope="row">
              <span class="key" style:--c={t.color}></span>{t.label}
            </th>
            {#each t.d as d, k (k)}<td class:best={authors[k] === t.best}>{fmt(d)}</td>{/each}
            <td class="best">{t.best}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  </details>
</section>

<section aria-labelledby="line-title">
  <h3 id="line-title">Where each text sits</h3>
  {#if authors.length > 2}
    <p class="ends">
      <label
        >Line from <select value={left} onchange={(e) => (leftPick = e.currentTarget.value)}>
          {#each authors.filter((a) => a !== right) as a (a)}<option value={a}>{a}</option>{/each}
        </select></label
      >
      <label
        >to <select value={right} onchange={(e) => (rightPick = e.currentTarget.value)}>
          {#each authors as a (a)}<option value={a}>{a}</option>{/each}
        </select></label
      >
    </p>
  {/if}
  <svg
    viewBox="0 0 {W} {height}"
    role="img"
    aria-label="Strip plot. {tested
      .map((t) => `${t.label} is closer to ${t.best}`)
      .join('. ')}."
  >
    {#each authors as a, r (a)}
      <text class="row-label" x="0" y={(r + 0.5) * ROW}>{a}</text>
      {#each known.filter((p) => p.author === a) as p, i (p.label)}
        <circle class="known" cx={sx(p.x)} cy={(r + 0.5) * ROW + ((i % 5) - 2) * 3} r="3.5">
          <title>{p.label}, {a}</title>
        </circle>
      {/each}
    {/each}
    <text class="row-label" x="0" y={testedY}>Unknown author</text>
    {#each tested as t (t.id)}
      {@const dy = labelDy.get(t.id)!}
      <circle class="tested" style:--c={t.color} cx={sx(t.x)} cy={testedY} r="6">
        <title>{t.label}</title>
      </circle>
      <text
        class="dot-label"
        x={sx(t.x)}
        y={testedY + dy}
        dominant-baseline={dy < 0 ? "auto" : "hanging"}>{t.label}</text
      >
    {/each}
    <text class="axis" x={sx(-limit)} y={height - 4}>← closer to {left}</text>
    <text class="axis" x={sx(limit)} y={height - 4} text-anchor="end">closer to {right} →</text>
  </svg>
  <details>
    <summary>Details</summary>
    <p class="hint">
      Small dots are the known texts, one row per author; hover for the text. Big dots are the samples with no author.
      Position is the cosine between a text's word-rate profile and the line from {left} to {right}.
    </p>
  </details>
</section>

<section aria-labelledby="markers-title">
  <h3 id="markers-title">The words that separate them</h3>
  <div class="scroll">
    <table>
      <thead>
        <tr>
          <th scope="col">Word</th>
          {#each authors as a (a)}<th scope="col">{a} mean</th>{/each}
          {#each tested as t (t.id)}<th scope="col">{t.label}</th>{/each}
        </tr>
      </thead>
      <tbody>
        {#each rows as j (j)}
          {@const own = tested.map((t) => rates(t.c)[j])}
          {@const max = Math.max(...authorRates.map((r) => r[j]), ...own)}
          <tr>
            <th scope="row">{candidates.vocab[j]}</th>
            {#each authorRates as r, k (k)}
              <td>
                <svg viewBox="-12 -12 24 24" role="img" aria-label={r[j].toFixed(2)}>
                  <circle class="known" r={radius(r[j], max)}><title>{r[j].toFixed(2)}</title></circle>
                </svg>
              </td>
            {/each}
            {#each tested as t, k (t.id)}
              <td>
                <svg viewBox="-12 -12 24 24" role="img" aria-label={own[k].toFixed(2)}>
                  <circle class="tested" style:--c={t.color} r={radius(own[k], max)}
                    ><title>{own[k].toFixed(2)}</title></circle
                  >
                </svg>
              </td>
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  <details>
    <summary>Details</summary>
    <p class="hint">
      The {MARKERS} words whose rates differ most between the authors' known texts. Circle area
        is the rate per 1,000 words, scaled within each row; hover for the number.
    </p>
  </details>
</section>


<style>
  section {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);
  }

  h3 {
    font-size: var(--text-lg);
    margin: 0;
  }

  .hint,
  caption {
    margin: 0;
    font-size: var(--text-sm);
    color: var(--color-text-muted);
  }

  .ends {
    display: flex;
    gap: var(--space-3);
    margin: 0;
    font-size: var(--text-sm);
  }

  select {
    font: inherit;
    color: var(--color-text);
    background: var(--color-surface);
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-md);
    padding: var(--space-1) var(--space-2);
    margin-left: var(--space-1);
  }

  svg {
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
  }

  .known {
    fill: var(--color-text-muted);
    fill-opacity: 0.6;
  }

  .tested {
    fill: var(--c);
    stroke: var(--color-bg);
    stroke-width: var(--chart-stroke);
  }

  .row-label,
  .dot-label,
  .axis {
    fill: var(--color-text);
    font-size: var(--text-xs);
  }

  .row-label,
  .axis {
    dominant-baseline: middle;
  }

  .dot-label {
    text-anchor: middle;
  }

  .axis {
    fill: var(--color-text-muted);
  }

  .scroll {
    overflow-x: auto;
  }

  table {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--text-sm);
  }

  caption {
    text-align: left;
    padding-bottom: var(--space-2);
  }

  th,
  td {
    padding: var(--space-1) var(--space-2);
    border-bottom: var(--border-width) solid var(--color-border);
    text-align: center;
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

  td svg {
    width: var(--space-5);
    margin: 0 auto;
  }

  td {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
  }

  .verdict {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .best {
    font-weight: var(--weight-bold);
  }

  .key {
    display: inline-block;
    width: var(--space-4);
    margin-right: var(--space-2);
    vertical-align: middle;
    border-top: var(--chart-stroke) solid var(--c);
  }
</style>
