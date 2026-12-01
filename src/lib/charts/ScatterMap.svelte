<script lang="ts">
  import { ldaMap, pcaMap, zs, type KnownText, type Model, type Tested } from "../attribution";
  import { background } from "../background";
  import { nearestOn, placeLabels, type Box } from "../labels";
  import { project, spread, unit, type Lda } from "../lda";
  import ChartCard from "../ui/ChartCard.svelte";
  import Swatch from "../ui/Swatch.svelte";

  type Props = {
    model: Model;
    known: KnownText[];
    tested: Tested[];
    colorOf: (author: string) => string;
    // "lda" separates the given authors; "pca" ignores them and maps the largest spread.
    kind?: "lda" | "pca";
    // With PCA, the words drawn as loading arrows.
    vocab?: string[];
    // Authors with one text: their marks are dashed and the result is provisional.
    thin?: string[];
    // Small projects fit the map here, at once, so it never shows pending.
    inline?: boolean;
  };
  let {
    model: modelNow,
    known: knownNow,
    tested: testedNow,
    colorOf,
    kind = "lda",
    vocab: vocabNow = [],
    thin = [],
    inline = false,
  }: Props = $props();

  const W = 600;
  const MAX_H = 560;
  const PAD = 28;

  // Fitting takes up to a second on large projects, so it runs in the worker. A map is drawn
  // with the texts it was fitted on, since the props may change while it runs.
  type Built = { map: Lda; model: Model; known: KnownText[]; tested: Tested[]; vocab: string[] };
  const fit = (m: Model, k: KnownText[], t: Tested[]) =>
    (kind === "pca" ? pcaMap : ldaMap)(m, k, t.map((x) => x.c));
  let fromWorker = $state.raw<Built | null>(null);
  let busy = $state(false);
  let sent: Omit<Built, "map"> | undefined;
  // svelte-ignore state_referenced_locally
  const run = background(kind, (map) => {
    if (!inline && sent) fromWorker = { map, ...sent };
    busy = false;
  });
  $effect(() => {
    if (inline) return;
    busy = true;
    sent = { model: modelNow, known: knownNow, tested: testedNow, vocab: vocabNow };
    run(
      modelNow,
      knownNow,
      testedNow.map((t) => t.c),
    );
  });
  const built = $derived<Built | null>(
    inline
      ? {
          map: fit(modelNow, knownNow, testedNow),
          model: modelNow,
          known: knownNow,
          tested: testedNow,
          vocab: vocabNow,
        }
      : fromWorker,
  );
  // Until the first map arrives the card is pending and draws nothing that reads these.
  const { map, model, known, tested, vocab } = $derived(
    built ?? {
      map: { axes: [], share: [], centre: [] },
      model: modelNow,
      known: knownNow,
      tested: testedNow,
      vocab: vocabNow,
    },
  );

  // PCA works on unit vectors, so both its fit and its placements go through `unit`. It is fitted
  // on every text, since it never looks at authors; LDA only on the known texts.
  const vec = (c: Tested["c"]) => (kind === "pca" ? unit(zs(model, c)) : zs(model, c));
  const axis = $derived(kind === "pca" ? "PC" : "LD");
  // Two authors give the author map one axis; each author then gets a lane of its own, with the
  // texts with no author in the middle one.
  const oneAxis = $derived(map.axes.length < 2);
  const LANE = 0.6;
  const LANE_PX = 48;
  // Two authors give one axis, each author a lane; the skeleton takes the height that will be drawn.
  const pendingRatio = $derived(
    W / (kind === "lda" && modelNow.authors.length < 3 ? 2 * PAD + LANE_PX : MAX_H),
  );
  const lane = (author: string) =>
    author ? ((model.authors.length - 1) / 2 - model.authors.indexOf(author)) * LANE : 0;
  const place = (c: Tested["c"], author: string) => {
    const xy = project(map, vec(c));
    return oneAxis ? [xy[0], lane(author)] : xy;
  };
  const points = $derived(known.map((t) => ({ ...t, xy: place(t, t.author) })));
  const samples = $derived(tested.map((t) => ({ ...t, xy: place(t.c, "") })));

  // Each author's mean and one-standard-deviation ellipse on the map.
  const groups = $derived(
    model.authors.map((a) => ({
      author: a,
      color: colorOf(a),
      ...spread(points.filter((p) => p.author === a).map((p) => p.xy)),
    })),
  );

  // Each text with no author and the author whose centre it lands nearest on the map.
  // Pending, the same sentence with the longest names and "100%" stands in, to hold its space.
  const longest = (xs: string[]) => xs.reduce((a, b) => (b.length > a.length ? b : a), "");
  const takeaway = $derived.by(() => {
    const share = built ? Math.round(((map.share[0] ?? 0) + (map.share[1] ?? 0)) * 100) : 100;
    if (!model.authors.length) {
      let a = longest(tested.map((t) => t.label)),
        b = a;
      if (built) {
        const all = samples.flatMap((a, i) => samples.slice(i + 1).map((b) => [a, b] as const));
        [a, b] = all
          .reduce((p, q) =>
            Math.hypot(q[0].xy[0] - q[1].xy[0], q[0].xy[1] - q[1].xy[1]) <
            Math.hypot(p[0].xy[0] - p[1].xy[0], p[0].xy[1] - p[1].xy[1])
              ? q
              : p,
          )
          .map((s) => s.label);
      }
      return `${a} and ${b} land closest together. The two axes hold ${share}% of the spread among the texts.`;
    }
    const near = tested.map((t, i) => {
      const s = built ? samples[i] : undefined;
      const author = s
        ? groups.reduce((a, b) =>
            Math.hypot(b.x - s.xy[0], b.y - s.xy[1]) < Math.hypot(a.x - s.xy[0], a.y - s.xy[1])
              ? b
              : a,
          ).author
        : longest(model.authors);
      return `${t.label} lands nearest the ${author} texts`;
    });
    return `${near.length ? `${near.join("; ")}. ` : ""}${
      kind === "pca"
        ? `The two axes hold ${share}% of the spread among the texts, found without knowing who wrote what.`
        : (built ? oneAxis : model.authors.length < 3)
          ? "With two authors the map has one axis, the line that best separates them."
          : `The two axes hold ${share}% of the spread between the authors.`
    }`;
  });

  // Same scale on both axes: distance on the map means the same thing in every direction.
  const frame = $derived.by(() => {
    const all = [...points.map((p) => p.xy), ...samples.map((s) => s.xy)];
    const [x0, x1, y0, y1] = [
      Math.min(...all.map((p) => p[0])),
      Math.max(...all.map((p) => p[0])),
      Math.min(...all.map((p) => p[1])),
      Math.max(...all.map((p) => p[1])),
    ];
    // One axis: x alone sets the scale; the lanes take a fixed height.
    const k = oneAxis
      ? (W - 2 * PAD) / (x1 - x0 || 1)
      : Math.min((W - 2 * PAD) / (x1 - x0 || 1), (MAX_H - 2 * PAD) / (y1 - y0 || 1));
    return { x0, x1, y0, y1, k, h: (y1 - y0) * k + 2 * PAD };
  });
  // Biplot: the words that pull hardest on the two axes, as arrows from the centre, scaled so the
  // longest reaches 80% of the nearest frame edge. Only direction and relative length mean anything.
  const LOADINGS = 8;
  const arrows = $derived.by(() => {
    if (kind !== "pca" || !vocab.length) return [];
    const ws = vocab
      .map((word, j) => ({ word, x: map.axes[0][j], y: map.axes[1]?.[j] ?? 0 }))
      .map((w) => ({ ...w, len: Math.hypot(w.x, w.y) }))
      .sort((a, b) => b.len - a.len)
      .slice(0, LOADINGS);
    const room = Math.min(
      ...[frame.x0, frame.x1, frame.y0, frame.y1].map((v) => Math.abs(v) || Infinity),
    );
    const k = (0.8 * room) / (ws[0]?.len || 1);
    return ws.map((w) => ({ ...w, x: w.x * k, y: w.y * k }));
  });
  const sx = (x: number) => PAD + (x - frame.x0) * frame.k;
  // A two-axis map that waits on the worker keeps the tallest frame, the height its skeleton held,
  // with the texts centred in it. SVG y grows downward; the second axis grows upward.
  const height = $derived(
    oneAxis ? 2 * PAD + ((frame.y1 - frame.y0) / LANE) * LANE_PX : inline ? frame.h : MAX_H,
  );
  const top = $derived(oneAxis ? 0 : (height - frame.h) / 2);
  const sy = (y: number) =>
    oneAxis ? PAD + ((frame.y1 - y) / LANE) * LANE_PX : top + PAD + (frame.y1 - y) * frame.k;
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const base = $derived(
    model.baseline === "batch"
      ? "your known texts' mean and spread (the baseline)"
      : "the reference corpus, 135 chunks of five kinds of writing (the baseline)",
  );

  // Label boxes are guessed from character count at the 12-unit label size.
  const LABEL_H = 14;
  const labelBox = (x: number, y: number, text: string, bold: boolean): Box => ({
    x,
    y,
    w: text.length * (bold ? 7.5 : 7) + 6,
    h: LABEL_H,
  });
  // Samples are placed first, then authors; later labels move out of the way, with a leader line
  // back to their dot or author centre when moved off it.
  const labels = $derived.by(() => {
    const items = [
      ...samples.map((s) => ({
        key: `s${s.id}`,
        text: s.label,
        cls: "sample",
        color: undefined as string | undefined,
        box: labelBox(sx(s.xy[0]), sy(s.xy[1]) - 12, s.label, true),
        ax: sx(s.xy[0]),
        ay: sy(s.xy[1]),
      })),
      ...groups.map((g) => ({
          key: `a${g.author}`,
          text: g.author,
          cls: "author",
          color: g.color,
          box: labelBox(sx(g.x), sy(g.y), g.author, true),
          ax: sx(g.x),
          ay: sy(g.y),
      })),
    ];
    const dots = samples.map((s) => ({ x: sx(s.xy[0]), y: sy(s.xy[1]), w: 14, h: 14 }));
    const at = placeLabels(
      items.map((i) => i.box),
      dots,
    );
    return items.map((item, k) => {
      const box = { ...item.box, ...at[k] };
      const end = nearestOn(box, item.ax, item.ay);
      const moved = Math.hypot(end.x - item.ax, end.y - item.ay) > 8;
      return { ...item, ...at[k], end, moved };
    });
  });
</script>

<ChartCard
  id="{kind}-map-title"
  title={kind === "pca" ? "How the texts cluster" : "How the authors separate"}
  {takeaway}
  provisional={thin.length > 0}
  pending={!built}
  updating={busy}
  figureRatio={pendingRatio}
>
  <svg
    viewBox="0 0 {W} {height}"
    role="img"
    aria-label="Scatter of every known text and text with no author on the two axes that {kind ===
    'pca'
      ? 'spread the texts most, ignoring authors'
      : 'best separate the authors'}."
  >
    <line class="zero" x1={sx(0)} x2={sx(0)} y1="0" y2={height} />
    {#if !oneAxis}<line class="zero" x1="0" x2={W} y1={sy(0)} y2={sy(0)} />{/if}
    {#each groups as g (g.author)}
      <g style:--c={g.color} class:thin={thin.includes(g.author)}>
        <ellipse
          class="spread"
          cx={sx(g.x)}
          cy={sy(g.y)}
          rx={g.rx * frame.k}
          ry={oneAxis ? LANE_PX / 4 : g.ry * frame.k}
          transform="rotate({-g.angle} {sx(g.x)} {sy(g.y)})"
        />
        {#each points.filter((p) => p.author === g.author) as p, i (i)}
          <circle class="known" cx={sx(p.xy[0])} cy={sy(p.xy[1])} r="3.5">
            <title>{p.label}, {p.author}</title>
          </circle>
        {/each}
      </g>
    {/each}
    {#each arrows as a (a.word)}
      <line class="loading" x1={sx(0)} y1={sy(0)} x2={sx(a.x)} y2={sy(a.y)} />
      <text
        class="word"
        x={sx(a.x)}
        y={sy(a.y)}
        dx={a.x < 0 ? -3 : 3}
        text-anchor={a.x < 0 ? "end" : "start"}>{a.word}</text
      >
    {/each}
    {#each samples as s (s.id)}
      <circle class="tested" cx={sx(s.xy[0])} cy={sy(s.xy[1])} r="6">
        <title>{s.label}</title>
      </circle>
    {/each}
    {#each labels as l (l.key)}
      {#if l.moved}
        <line
          class="leader"
          style:--c={l.color ?? "var(--color-text-muted)"}
          x1={l.ax}
          y1={l.ay}
          x2={l.end.x}
          y2={l.end.y}
        />
      {/if}
    {/each}
    {#each labels as l (l.key)}
      <text class={l.cls} style:--c={l.color ?? "var(--color-text)"} x={l.x} y={l.y}>{l.text}</text>
    {/each}
    <text class="axis" x={W - 4} y={sy(0) - 6} text-anchor="end">{axis}1 · {pct(map.share[0])}</text>
    {#if !oneAxis}<text class="axis" x={sx(0) + 6} y="10">{axis}2 · {pct(map.share[1] ?? 0)}</text>{/if}
  </svg>
  {#snippet legend()}
    {#each model.authors as a (a)}<span
        ><Swatch color={colorOf(a)} dashed={thin.includes(a)} /> {a}</span
      >{/each}
    {#if tested.length}<span><Swatch hollow /> No author</span>{/if}
  {/snippet}
  {#snippet numbers()}
    <table>
      <caption>Coordinates on the map.</caption>
      <thead>
        <tr><th scope="col">Text</th><th scope="col">Author</th><th scope="col">{axis}1</th><th scope="col">{axis}2</th></tr>
      </thead>
      <tbody>
        {#each samples as s (s.id)}
          <tr><th scope="row">{s.label}</th><td>—</td><td>{s.xy[0].toFixed(3)}</td><td>{(s.xy[1] ?? 0).toFixed(3)}</td></tr>
        {/each}
        {#each points as p, i (i)}
          <tr><th scope="row">{p.label}</th><td>{p.author}</td><td>{p.xy[0].toFixed(3)}</td><td>{(p.xy[1] ?? 0).toFixed(3)}</td></tr>
        {/each}
      </tbody>
    </table>
    {#if arrows.length}
      <table>
        <caption>The {LOADINGS} words that weigh most on the two axes (loadings).</caption>
        <thead><tr><th scope="col">Word</th><th scope="col">PC1</th><th scope="col">PC2</th></tr></thead>
        <tbody>
          {#each arrows as a (a.word)}
            {@const j = vocab.indexOf(a.word)}
            <tr><th scope="row">{a.word}</th><td>{map.axes[0][j].toFixed(3)}</td><td>{(map.axes[1]?.[j] ?? 0).toFixed(3)}</td></tr>
          {/each}
        </tbody>
      </table>
    {/if}
  {/snippet}
  {#snippet howTo()}
    {#if kind === "pca"}
      <p>
        Principal component analysis on {model.mean.length} common words, Burrows' classic view,
        with each word scored against {base}. Unlike the author map, it is never told who wrote
        what: PC1 is the direction in which the texts differ most, and PC2 the most after that. If authors still form their
        own clouds here, the separation is real rather than drawn by the method. If PC1 splits texts
        by genre or period instead, that is what dominates the word rates, and verdicts may be
        measuring it too.
      </p>
      <p>
        Each text's scores are scaled to length 1 first, so distance on the map follows Cosine Delta.
        The percentages are each axis's part of the total variance. Colours are added after the fit.
        The arrows are the {LOADINGS} words that weigh most on the two axes: a text lies toward a
        word's arrow when it uses that word more than the average known text.
      </p>
    {:else}
      <p>
        Linear discriminant analysis on {model.mean.length} common words, each scored against
        {base}: LD1 is the weighting that
        pulls the author means furthest apart compared with how much each author's own texts vary,
        and LD2 the best one left after that. The percentages are each axis's part of the spread
        between authors; whatever the remaining axes hold isn't shown. With two authors there is
        only LD1, and each author gets a lane of its own.
      </p>
      <p>
        Small dots are the known texts, with an ellipse of one standard deviation around each author;
        rings are the texts with no author. The known texts trained the axes, so their clusters look
        tighter than a new text by the same author would land.
      </p>
    {/if}
  {/snippet}
</ChartCard>

<style>
  svg {
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
  }

  .leader {
    stroke: var(--c);
    stroke-width: 1;
    stroke-opacity: 0.6;
  }

  .loading {
    stroke: var(--color-text-muted);
    stroke-width: 1;
    stroke-opacity: 0.7;
  }

  .word {
    font-size: var(--text-xs);
    font-style: italic;
    fill: var(--color-text-muted);
    dominant-baseline: middle;
    paint-order: stroke;
    stroke: var(--color-surface);
    stroke-width: var(--chart-halo);
  }

  .zero {
    stroke: var(--color-border);
    stroke-width: 1;
  }

  .spread {
    fill: var(--c);
    fill-opacity: var(--chart-fill-opacity);
    stroke: var(--c);
    stroke-opacity: 0.4;
  }

  .known {
    fill: var(--c);
    fill-opacity: 0.85;
  }

  .thin .known {
    fill-opacity: 0.35;
    stroke: var(--c);
    stroke-dasharray: 2 1.5;
  }

  .thin .spread {
    stroke-dasharray: var(--chart-dash);
  }

  .tested {
    fill: var(--color-surface);
    stroke: var(--color-text);
    stroke-width: var(--chart-stroke);
  }

  table + table {
    margin-top: var(--space-4);
  }

  .author,
  .sample,
  .axis {
    font-size: var(--text-xs);
    fill: var(--color-text);
    paint-order: stroke;
    stroke: var(--color-surface);
    stroke-width: var(--chart-halo);
    stroke-linejoin: round;
  }

  .author,
  .sample {
    text-anchor: middle;
    dominant-baseline: middle;
  }

  .author {
    fill: var(--c);
    font-weight: var(--weight-bold);
  }

  .sample {
    font-weight: var(--weight-bold);
  }

  .axis {
    fill: var(--color-text-muted);
  }
</style>
