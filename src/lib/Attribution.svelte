<script lang="ts">
  import {
    distances,
    balancedAccuracy,
    leaveOneOut,
    markers,
    mfwCurve,
    nearest,
    position,
    rates,
    rolling,
    tokens,
    wordCounts,
    type Candidates,
    type Model,
  } from "./attribution";
  import { background } from "./background";
  import ConsensusTree from "./ConsensusTree.svelte";
  import LdaMap from "./LdaMap.svelte";

  type Props = {
    candidates: Candidates;
    // The known texts' tokens by author, to rebuild the vocabulary at other sizes.
    known: Parameters<typeof mfwCurve>[0];
    texts: { id: number; label: string; slot: number; text: string }[];
    // The author's mean on the radar, 0 when it isn't plotted.
    authorSlot?: (author: string) => number;
    // Fitted once by the project and shared by both parts.
    model: Model;
    loo: ReturnType<typeof leaveOneOut>;
    // Which views to draw: the comparison views, or the verdict and its evidence.
    part: "comparing" | "verdict";
  };
  let {
    candidates,
    known: knownTokens,
    texts,
    authorSlot = () => 0,
    model,
    loo,
    part,
  }: Props = $props();

  const MARKERS = 15;
  // Strip plot geometry, in SVG units.
  const W = 600;
  const LEFT = 110;
  const ROW = 36;

  const authors = $derived(model.authors);

  // The strip plot's two ends; with more than two authors the reader picks them.
  let rightPick = $state("");
  let leftPick = $state("");
  // Off by default: the rings are useful but busy.
  let showMisses = $state(false);
  const right = $derived(authors.includes(rightPick) ? rightPick : authors[0]);
  const left = $derived(
    authors.includes(leftPick) && leftPick !== right ? leftPick : authors.find((a) => a !== right)!,
  );
  const at = (c: Parameters<typeof position>[1]) =>
    position(model, c, authors.indexOf(right), authors.indexOf(left));

  // Counts per text, kept while the vocabulary is the same array; only current texts stay.
  let countCache = new Map<string, ReturnType<typeof wordCounts>>();
  let countVocab: string[] = [];

  const missTo = $derived(new Map(loo.misses.map((m) => [m.index, m.to])));
  const known = $derived(candidates.texts.map((p, i) => ({ ...p, x: at(p), miss: missTo.get(i) })));
  const tested = $derived.by(() => {
    const fresh = countVocab === candidates.vocab;
    const next = new Map<string, ReturnType<typeof wordCounts>>();
    const out = texts.map((t) => {
      const c = (fresh ? countCache.get(t.text) : undefined) ?? wordCounts(t.text, candidates.vocab);
      next.set(t.text, c);
      // Samples off the radar have no series colour.
      const color = t.slot ? `var(--series-${t.slot})` : "var(--color-text)";
      const d = distances(model, c);
      // The three closest authors, shaded in Details; with two authors that's everyone, so none.
      const near = new Set(
        authors.length > 2
          ? d
              .map((v, k) => [v ?? Infinity, k])
              .sort((a, b) => a[0] - b[0])
              .slice(0, 3)
              .map(([, k]) => k)
          : [],
      );
      return { ...t, color, c, x: at(c), d, near, best: nearest(model, c) };
    });
    countCache = next;
    countVocab = candidates.vocab;
    return out;
  });
  // An author keeps their radar colour. An end that has none takes a series colour nothing on
  // the radar is using; other authors without one stay grey.
  const rowColors = $derived.by(() => {
    const used = new Set([...tested.map((t) => t.slot), ...authors.map((a) => authorSlot(a))]);
    const free = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].filter((s) => !used.has(s));
    const series = (s: number | undefined) => (s ? `var(--series-${s})` : undefined);
    return new Map(
      authors.map((a) => [
        a,
        series(authorSlot(a)) ??
          (a === left ? series(free[0]) : a === right ? series(free[1]) : undefined),
      ]),
    );
  });
  const rowColor = (a: string) => rowColors.get(a) ?? (a === left || a === right ? "var(--color-accent)" : undefined);
  // Each author's spread on the line: mean ± one standard deviation of their known texts.
  const bands = $derived(
    new Map(
      authors.map((a) => {
        const xs = known.filter((p) => p.author === a).map((p) => p.x);
        const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
        const sd =
          xs.length > 1 ? Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / (xs.length - 1)) : 0;
        return [a, { mean, sd }];
      }),
    ),
  );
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

  // Rolling classification: window and step in words; a strip needs at least two windows.
  const WINDOW = 1000;
  const STEP = 250;
  const MIN_WORDS = WINDOW + STEP;
  const STRIP = 28;
  // Tokens per text, kept across edits to other texts.
  let tokCache = new Map<string, string[]>();
  const rolls = $derived.by(() => {
    const next = new Map<string, string[]>();
    const out = tested
      .map((t) => {
        const toks = tokCache.get(t.text) ?? tokens(t.text);
        next.set(t.text, toks);
        return { ...t, words: toks.length, windows: rolling(model, toks, candidates.vocab, WINDOW, STEP) };
      })
      .filter((r) => r.windows.length > 1);
    tokCache = next;
    return out;
  });
  const rollAuthors = $derived(authors.filter((a) => rolls.some((r) => r.windows.some((w) => w.nearest === a))));
  // Each window is drawn over its middle `STEP` words, so neighbouring cells tile without overlap.
  const wx = (words: number, at: number) => LEFT + (at / words) * (W - LEFT - 10);
  // One leave-one-out per size is O(texts² × words): about 3.4 s for 210 texts of 2,000 words,
  // so the curve runs in a worker, and only while its disclosure is open.
  let curveOpen = $state(false);
  let curve = $state.raw<ReturnType<typeof mfwCurve>>([]);
  let curveBusy = $state(false);
  const runCurve = background("curve", (result) => {
    curve = result;
    curveBusy = false;
  });
  $effect(() => {
    if (!curveOpen) return;
    curveBusy = true;
    runCurve(knownTokens);
  });
  const chance = $derived(1 / authors.length);
  // Curve geometry: sizes evenly spaced, accuracy 0–100% upward.
  const CH = 160;
  const cx = (i: number) => LEFT / 2 + (i / Math.max(1, curve.length - 1)) * (W - LEFT);
  const cy = (v: number) => 10 + (1 - v) * CH;
  const pct = (v: number) => `${Math.round(v * 100)}%`;

  const fmt = (v: number | null) => (v === null ? "—" : v.toFixed(2));
  const radius = (v: number, max: number) => (max ? Math.sqrt(v / max) * 11 : 0);
</script>

{#if part === "verdict"}
<section aria-labelledby="verdict-title">
  <h3 id="verdict-title">Verdict</h3>
  <ul class="verdict">
    {#each tested as t (t.id)}
      <li><span class="key" style:--c={t.color}></span>{t.label} is closer to <strong>{t.best}</strong>.</li>
    {/each}
  </ul>
  <p class="hint">
    Track record: holding out one known text at a time, {loo.correct} of {loo.total} go back to the right
    author, {Math.round(balancedAccuracy(loo.byAuthor) * 100)}% per author on average, where guessing
    would get {Math.round(100 / loo.byAuthor.length)}%.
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
            {#each t.d as d, k (k)}<td class:best={authors[k] === t.best} class:near={t.near.has(k)}>{fmt(d)}</td>{/each}
            <td class="best">{t.best}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  <div class="scroll">
    <table>
      <caption>Track record by author: known texts that go back to their author when held out.</caption>
      <thead>
        <tr><th scope="col">Author</th><th scope="col">Back to author</th></tr>
      </thead>
      <tbody>
        {#each loo.byAuthor as a (a.author)}
          <tr><th scope="row">{a.author}</th><td>{a.correct} of {a.total}</td></tr>
        {/each}
      </tbody>
    </table>
  </div>
  </details>
</section>

<section aria-labelledby="line-title">
  <h3 id="line-title">Where each text sits</h3>
  <p class="ends">
    {#if authors.length > 2}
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
    {/if}
    <label class="toggle"
      ><input type="checkbox" bind:checked={showMisses} /> Ring misclassified known texts ({loo.misses.length})</label
    >
  </p>
  <svg
    viewBox="0 0 {W} {height}"
    role="img"
    aria-label="Strip plot. {tested
      .map((t) => `${t.label} is closer to ${t.best}`)
      .join('. ')}."
  >
    <line class="midline" x1={sx(0)} x2={sx(0)} y1="0" y2={testedY + ROW / 2} />
    {#each tested as t (t.id)}
      <line class="guide" style:--c={t.color} x1={sx(t.x)} x2={sx(t.x)} y1="0" y2={testedY} />
    {/each}
    {#each authors as a, r (a)}
      {@const y = (r + 0.5) * ROW}
      {@const band = bands.get(a)!}
      {@const end = a === left || a === right}
      <g class="row" class:end class:coloured={!!rowColor(a)} style:--c={rowColor(a) ?? "var(--color-text-muted)"}>
        <text class="row-label" x="0" {y}>{a}</text>
        <rect
          class="band"
          x={sx(band.mean - band.sd)}
          y={y - 9}
          width={sx(band.mean + band.sd) - sx(band.mean - band.sd)}
          height="18"
          rx="4"
        />
        <line class="mean" x1={sx(band.mean)} x2={sx(band.mean)} y1={y - 11} y2={y + 11} />
        {#each known.filter((p) => p.author === a) as p, i (p.label)}
          {@const cy = y + ((i % 5) - 2) * 3}
          <circle class="known" cx={sx(p.x)} {cy} r="3.5">
            <title>{p.label}, {a}{p.miss ? ` (held out, it goes to ${p.miss})` : ""}</title>
          </circle>
          {#if showMisses && p.miss}<circle class="miss" cx={sx(p.x)} {cy} r="6.5" />{/if}
        {/each}
      </g>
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
    <text class="axis" style:--c={rowColor(left)} x={sx(-limit)} y={height - 4}>← closer to {left}</text>
    <text class="axis" style:--c={rowColor(right)} x={sx(limit)} y={height - 4} text-anchor="end">closer to {right} →</text>
  </svg>
  <details>
    <summary>Details</summary>
    <p class="hint">
      Small dots are the known texts, one row per author; hover for the text. Big dots are the samples with no author,
      with a dashed line up through the author rows. The shaded band covers each author's mean ± one standard
      deviation, with a tick at the mean; dots outside it are that author's strays. With the checkbox on, a ring
      marks a misclassified known text: held out of the model, it goes to another author. The faint centre line is equally far from both ends.
      Position is the cosine between a text's word-rate profile and the line from {left} to {right}.
    </p>
  </details>
</section>

<section aria-labelledby="curve-title">
  <h3 id="curve-title">Track record by vocabulary size</h3>
  <details bind:open={curveOpen}>
    <summary>Show the curve</summary>
    {#if curveBusy}<p class="hint" aria-live="polite">{curve.length ? "Updating…" : "Working it out…"}</p>{/if}
    {#if curve.length}
      <svg
        viewBox="0 0 {W} {CH + 40}"
        role="img"
        aria-label="Line chart. {curve.map((p) => `${p.size} words: ${pct(p.balanced)}`).join(', ')}."
      >
        {#each [0, 0.5, 1] as v (v)}
          <line class="midline" x1={cx(0)} x2={cx(curve.length - 1)} y1={cy(v)} y2={cy(v)} />
          <text class="axis" style:--c="var(--color-text-muted)" x={cx(0) - 8} y={cy(v)} text-anchor="end"
            >{pct(v)}</text
          >
        {/each}
        <line class="chance" x1={cx(0)} x2={cx(curve.length - 1)} y1={cy(chance)} y2={cy(chance)} />
        <text class="axis" style:--c="var(--color-text-muted)" x={cx(curve.length - 1)} y={cy(chance) - 8} text-anchor="end"
          >guessing</text
        >
        <polyline class="curve" points={curve.map((p, i) => `${cx(i)},${cy(p.balanced)}`).join(" ")} />
        {#each curve as p, i (p.size)}
          <circle class="tested" class:current={p.size === candidates.vocab.length} style:--c="var(--color-accent)" cx={cx(i)} cy={cy(p.balanced)} r={p.size === candidates.vocab.length ? 6 : 3.5}>
            <title>{p.size} words: {pct(p.balanced)}</title>
          </circle>
          <text class="dot-label" x={cx(i)} y={CH + 32} class:best={p.size === candidates.vocab.length}>{p.size}</text>
        {/each}
      </svg>
      <details>
        <summary>Show numbers</summary>
        <div class="scroll">
          <table>
            <thead>
              <tr><th scope="col">Words</th><th scope="col">Back to author</th><th scope="col">Per author</th></tr>
            </thead>
            <tbody>
              {#each curve as p (p.size)}
                <tr class:best={p.size === candidates.vocab.length}>
                  <th scope="row">{p.size}</th><td>{p.correct} of {p.total}</td><td>{pct(p.balanced)}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </details>
      <p class="hint">
        The same leave-one-out track record as the verdict, with the vocabulary cut to each size; the
        big dot is the {candidates.vocab.length} words the verdicts use, and the dashed line is guessing.
        Small lists miss signal; long ones let topic words in, and topic tells genre or subject rather than
        author. In a Federalist test 100 words did best (50 of 65 papers), and 500 fell to 40. If the
        curve peaks far from the big dot, read the verdicts with that in mind.
      </p>
    {/if}
  </details>
</section>
{:else}
<div class="pair">

<LdaMap kind="pca" vocab={candidates.vocab} {model} known={candidates.texts} {tested} colorOf={rowColor} />
{#if authors.length > 2}
  <LdaMap {model} known={candidates.texts} {tested} colorOf={rowColor} />
{:else}
  <section aria-labelledby="lda-map-title">
    <h3 id="lda-map-title">Author map</h3>
    <p class="hint">Needs a third author with two or more ticked texts to draw the author map.</p>
  </section>
{/if}
</div>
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
{#if rolls.length}
  <section aria-labelledby="rolling-title">
    <h3 id="rolling-title">Along each text</h3>
    <ul class="legend">
      {#each rollAuthors as a (a)}
        <li><span class="swatch" style:--c={rowColor(a) ?? "var(--color-text-muted)"}></span>{a}</li>
      {/each}
    </ul>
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
            style:--c={rowColor(w.nearest) ?? "var(--color-text-muted)"}
            x={x0}
            {y}
            width={wx(r.words, w.start + (WINDOW + STEP) / 2) - x0}
            height={STRIP - 8}
            ><title
              >Words {w.start + 1}–{w.end}: closer to {w.nearest} ({fmt(w.distances[authors.indexOf(w.nearest)])})</title
            ></rect
          >
        {/each}
      {/each}
    </svg>
    <p class="hint">Only texts of {MIN_WORDS.toLocaleString()} words or more get a strip.</p>
    <details>
      <summary>Details</summary>
      <p class="hint">
        Rolling classification (Eder 2016): a {WINDOW.toLocaleString()}-word window slides along each
        text {STEP} words at a time, and each window goes to the author whose known texts are closest by
        Cosine Delta, as in the verdict. Each cell covers the middle {STEP} words of its window, so the
        first and last {(WINDOW - STEP) / 2} words of a text have no cell. A strip spans its whole text,
        whatever its length; hover a cell for its word range and distance. A colour change suggests a
        change of hand, but {WINDOW.toLocaleString()} words is short for Delta, so isolated cells are
        noise more often than not.
      </p>
    </details>
  </section>
{/if}

<ConsensusTree known={knownTokens} {tested} colorOf={rowColor} />

{/if}

<style>
  section {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);
  }

  .pair {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-6);
  }

  @media (min-width: 64rem) {
    .pair {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  .hint,
  caption {
    margin: 0;
    font-size: var(--text-sm);
    color: var(--color-text-muted);
  }

  .ends {
    flex-wrap: wrap;
    align-items: center;
    display: flex;
    gap: var(--space-3);
    margin: 0;
    font-size: var(--text-sm);
  }

  .toggle {
    color: var(--color-text-muted);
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

  .row .known {
    fill: var(--c);
  }

  .row.end .known {
    fill-opacity: 0.9;
  }

  .row.coloured .row-label {
    fill: var(--c);
  }

  .row.end .row-label {
    font-weight: var(--weight-bold);
  }

  .band {
    fill: var(--c);
    fill-opacity: var(--chart-fill-opacity);
  }

  .mean {
    stroke: var(--c);
    stroke-width: var(--chart-stroke);
  }

  .miss {
    fill: none;
    stroke: var(--color-danger);
    stroke-width: 1.5;
  }

  .midline {
    stroke: var(--color-border);
    stroke-width: 1;
  }

  .guide {
    stroke: var(--c);
    stroke-dasharray: var(--chart-dash);
    stroke-opacity: 0.6;
  }

  .chance {
    stroke: var(--color-text-muted);
    stroke-dasharray: var(--chart-dash);
  }

  .curve {
    fill: none;
    stroke: var(--color-accent);
    stroke-width: var(--chart-stroke);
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
    fill: var(--c);
  }

  .scroll {
    overflow-x: auto;
  }

  .track {
    fill: var(--color-border);
  }

  .cell {
    fill: var(--c);
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: var(--text-sm);
  }

  .swatch {
    display: inline-block;
    width: var(--space-3);
    height: var(--space-3);
    margin-right: var(--space-1);
    vertical-align: middle;
    background: var(--c);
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

  .near {
    background: color-mix(in oklab, var(--color-accent) 22%, transparent);
  }

  .key {
    display: inline-block;
    width: var(--space-4);
    margin-right: var(--space-2);
    vertical-align: middle;
    border-top: var(--chart-stroke) solid var(--c);
  }
</style>
