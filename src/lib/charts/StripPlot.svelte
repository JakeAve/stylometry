<script lang="ts">
  import { position, type KnownText, type leaveOneOut, type Model, type Tested } from "../attribution";
  import ChartCard from "../ui/ChartCard.svelte";
  import Swatch from "../ui/Swatch.svelte";

  type Props = {
    model: Model;
    known: KnownText[];
    tested: Tested[];
    // The track record, when an author has two texts to hold out.
    loo: ReturnType<typeof leaveOneOut> | null;
    colorOf: (author: string) => string;
    thin?: string[];
  };
  let { model, known: knownTexts, tested: testedTexts, loo, colorOf, thin = [] }: Props = $props();

  // Drawn at the figure's own width, so one unit is one CSS pixel and labels keep their size.
  let box = $state(600);
  // Before layout (or while hidden) the box measures 0; keep the geometry positive.
  const W = $derived(Math.max(box, 360));
  const LEFT = 120;
  const ROW = 36;

  const authors = $derived(model.authors);
  // The line's two ends; with more than two authors the reader picks them.
  let rightPick = $state("");
  let leftPick = $state("");
  // Off by default: the rings are useful but busy.
  let showMisses = $state(false);
  const right = $derived(authors.includes(rightPick) ? rightPick : authors[0]);
  const left = $derived(
    authors.includes(leftPick) && leftPick !== right
      ? leftPick
      : authors.find((a) => a !== right)!,
  );
  const at = (c: Parameters<typeof position>[1]) =>
    position(model, c, authors.indexOf(right), authors.indexOf(left));

  const missTo = $derived(new Map((loo?.misses ?? []).map((m) => [m.index, m.to])));
  const known = $derived(knownTexts.map((p, i) => ({ ...p, x: at(p), miss: missTo.get(i) })));
  const tested = $derived(testedTexts.map((t) => ({ ...t, x: at(t.c) })));
  // Each author's spread on the line: mean ± one standard deviation of their known texts.
  const bands = $derived(
    new Map(
      authors.map((a) => {
        const xs = known.filter((p) => p.author === a).map((p) => p.x);
        const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
        const sd =
          xs.length > 1
            ? Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / (xs.length - 1))
            : 0;
        return [a, { mean, sd }];
      }),
    ),
  );
  const inside = (a: string, x: number) => {
    const b = bands.get(a)!;
    return Math.abs(x - b.mean) <= b.sd;
  };
  const takeaway = $derived(
    (authors.length > 2 ? `On the line from ${left} to ${right}, ` : "") +
      tested
        .map((t) => {
          const home = [right, left].find((a) => inside(a, t.x));
          return home
            ? `${t.label} sits within ${home}'s usual range`
            : `${t.label} leans toward ${t.x > 0 ? right : left}, outside both authors' usual range`;
        })
        .join("; ") +
      ".",
  );

  // Labels step through four heights in left-to-right order, so close neighbours don't collide.
  const LEVELS = [-11, 11, -24, 24];
  const labelDy = $derived(
    new Map([...tested].sort((a, b) => a.x - b.x).map((t, i) => [t.id, LEVELS[i % 4]])),
  );
  // Symmetric domain that fits every dot, at least ±0.5.
  const limit = $derived(
    Math.max(
      0.5,
      Math.ceil(Math.max(...[...known, ...tested].map((p) => Math.abs(p.x))) * 10) / 10,
    ),
  );
  const sx = (x: number) => LEFT + ((x + limit) / (2 * limit)) * (W - LEFT - 10);
  const testedY = $derived(authors.length * ROW + ROW);
  const height = $derived(testedY + ROW + 24);
</script>

<ChartCard id="line-title" title="Where each text sits" {takeaway} provisional={thin.length > 0}>
  {#snippet controls()}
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
    {#if loo}
      <label
        ><input type="checkbox" bind:checked={showMisses} /> Ring known texts that go elsewhere ({loo
          .misses.length})</label
      >
    {/if}
  {/snippet}
  <div bind:clientWidth={box}>
    <svg
      viewBox="0 0 {W} {height}"
      role="img"
      aria-label="Strip plot. {tested.map((t) => `${t.label} is closer to ${t.best}`).join('. ')}."
    >
      <line class="midline" x1={sx(0)} x2={sx(0)} y1="0" y2={testedY + ROW / 2} />
      {#each tested as t (t.id)}
        <line class="guide" x1={sx(t.x)} x2={sx(t.x)} y1="0" y2={testedY} />
      {/each}
      {#each authors as a, r (a)}
        {@const y = (r + 0.5) * ROW}
        {@const band = bands.get(a)!}
        <g
          class="row"
          class:end={a === left || a === right}
          class:thin={thin.includes(a)}
          style:--c={colorOf(a)}
        >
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
            <circle class="known" class:miss={showMisses && p.miss} cx={sx(p.x)} {cy} r="3.5">
              <title>{p.label}, {a}{p.miss ? ` (held out, it goes to ${p.miss})` : ""}</title>
            </circle>
          {/each}
        </g>
      {/each}
      <text class="row-label" x="0" y={testedY}>No author</text>
      {#each tested as t (t.id)}
        {@const dy = labelDy.get(t.id)!}
        <circle class="tested" cx={sx(t.x)} cy={testedY} r="6">
          <title>{t.label}</title>
        </circle>
        <text
          class="dot-label"
          x={sx(t.x)}
          y={testedY + dy}
          dominant-baseline={dy < 0 ? "auto" : "hanging"}>{t.label}</text
        >
      {/each}
      <text class="axis" style:--c={colorOf(left)} x={sx(-limit)} y={height - 4}
        >← closer to {left}</text
      >
      <text class="axis" style:--c={colorOf(right)} x={sx(limit)} y={height - 4} text-anchor="end"
        >closer to {right} →</text
      >
    </svg>
  </div>
  {#snippet legend()}
    {#each authors as a (a)}<span
        ><Swatch color={colorOf(a)} dashed={thin.includes(a)} /> {a}</span
      >{/each}
    <span><Swatch hollow /> No author</span>
  {/snippet}
  {#snippet numbers()}
    <table>
      <caption>Position on the line from {left} (−1) to {right} (+1).</caption>
      <thead><tr><th scope="col">Text</th><th scope="col">Position</th></tr></thead>
      <tbody>
        {#each tested as t (t.id)}
          <tr><th scope="row">{t.label}</th><td>{t.x.toFixed(3)}</td></tr>
        {/each}
        {#each authors as a (a)}
          {@const b = bands.get(a)!}
          <tr>
            <th scope="row">{a}, mean ± sd</th><td>{b.mean.toFixed(3)} ± {b.sd.toFixed(3)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/snippet}
  {#snippet howTo()}
    <p>
      Small dots are the known texts, one row per author; hover for the text. Rings are the texts
      with no author, with a dashed line up through the author rows. The shaded band covers each
      author's mean ± one standard deviation, with a tick at the mean; dots outside it are that
      author's strays. With the checkbox on, an ink ring marks a known text that, held out of the
      model, goes to another author. The faint centre line is equally far from both ends.
    </p>
    <p>
      Position is the cosine between a text's word-rate profile and the line from {left} to {right},
      with words scored against {model.baseline === "batch"
        ? "your known texts' own mean and spread (the baseline)"
        : "the reference corpus, 135 chunks of five kinds of writing (the baseline), since an author with one text has no spread of its own"}.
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

  .known {
    fill: var(--c);
    fill-opacity: 0.6;
  }

  .row.end .known {
    fill-opacity: 0.9;
  }

  .thin .known {
    fill-opacity: 0.35;
    stroke: var(--c);
    stroke-dasharray: 2 1.5;
  }

  .known.miss {
    fill-opacity: 1;
    stroke: var(--color-text);
    stroke-width: var(--chart-stroke);
  }

  .row-label {
    fill: var(--c, var(--color-text));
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

  .midline {
    stroke: var(--color-border);
  }

  .guide {
    stroke: var(--color-text);
    stroke-dasharray: var(--chart-dash);
    stroke-opacity: 0.5;
  }

  .tested {
    fill: var(--color-surface);
    stroke: var(--color-text);
    stroke-width: var(--chart-stroke);
  }

  .row-label,
  .dot-label,
  .axis {
    font-size: var(--text-xs);
  }

  .dot-label {
    fill: var(--color-text);
    text-anchor: middle;
  }

  .row-label,
  .axis {
    dominant-baseline: middle;
  }

  .axis {
    fill: var(--c);
  }
</style>
