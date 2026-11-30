<script lang="ts">
  import { zs, type Counts, type KnownText, type Model } from "./attribution";
  import { lda, project } from "./lda";
  import { nearestOn, placeLabels, type Box } from "./labels";

  type Props = {
    model: Model;
    known: KnownText[];
    tested: { id: number; label: string; color: string; c: Counts }[];
    // An author's colour, or undefined to draw them grey.
    colorOf: (author: string) => string | undefined;
  };
  let { model, known, tested, colorOf }: Props = $props();

  const W = 600;
  const MAX_H = 560;
  const PAD = 28;

  const map = $derived(
    lda(
      known.map((t) => zs(model, t)),
      known.map((t) => t.author),
    ),
  );
  const points = $derived(known.map((t) => ({ ...t, xy: project(map, zs(model, t)) })));
  const samples = $derived(tested.map((t) => ({ ...t, xy: project(map, zs(model, t.c)) })));

  // Each author's mean and one-standard-deviation ellipse on the map.
  const groups = $derived(
    model.authors.map((a) => {
      const ps = points.filter((p) => p.author === a).map((p) => p.xy);
      const [mx, my] = [0, 1].map((k) => ps.reduce((s, p) => s + p[k], 0) / ps.length);
      const n = Math.max(1, ps.length - 1);
      const sxx = ps.reduce((s, p) => s + (p[0] - mx) ** 2, 0) / n;
      const syy = ps.reduce((s, p) => s + (p[1] - my) ** 2, 0) / n;
      const sxy = ps.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / n;
      const half = (sxx + syy) / 2;
      const root = Math.sqrt(((sxx - syy) / 2) ** 2 + sxy ** 2);
      return {
        author: a,
        color: colorOf(a),
        x: mx,
        y: my,
        rx: Math.sqrt(half + root),
        ry: Math.sqrt(Math.max(0, half - root)),
        angle: (Math.atan2(2 * sxy, sxx - syy) / 2) * (180 / Math.PI),
      };
    }),
  );

  // Same scale on both axes: distance on the map means the same thing in every direction.
  const frame = $derived.by(() => {
    const all = [...points.map((p) => p.xy), ...samples.map((s) => s.xy)];
    const [x0, x1, y0, y1] = [
      Math.min(...all.map((p) => p[0])),
      Math.max(...all.map((p) => p[0])),
      Math.min(...all.map((p) => p[1])),
      Math.max(...all.map((p) => p[1])),
    ];
    const k = Math.min((W - 2 * PAD) / (x1 - x0 || 1), (MAX_H - 2 * PAD) / (y1 - y0 || 1));
    return { x0, y1, k, h: (y1 - y0) * k + 2 * PAD };
  });
  const sx = (x: number) => PAD + (x - frame.x0) * frame.k;
  // SVG y grows downward; LD2 grows upward.
  const sy = (y: number) => PAD + (frame.y1 - y) * frame.k;
  const pct = (x: number) => `${Math.round(x * 100)}%`;

  // Label boxes are guessed from character count at the 12-unit label size.
  const LABEL_H = 14;
  const labelBox = (x: number, y: number, text: string, bold: boolean): Box => ({
    x,
    y,
    w: text.length * (bold ? 7.5 : 7) + 6,
    h: LABEL_H,
  });
  // Samples are placed first, then coloured authors, then grey ones; later labels move out of
  // the way, with a leader line back to their dot or author centre when moved off it.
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
      ...[...groups]
        .sort((a, b) => +!!b.color - +!!a.color)
        .map((g) => ({
          key: `a${g.author}`,
          text: g.author,
          cls: "author",
          color: g.color,
          box: labelBox(sx(g.x), sy(g.y), g.author, !!g.color),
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

<section aria-labelledby="map-title">
  <h3 id="map-title">Author map</h3>
  <svg
    viewBox="0 0 {W} {frame.h}"
    role="img"
    aria-label="Scatter of every known text and sample on the two axes that best separate the authors."
  >
    <line class="zero" x1={sx(0)} x2={sx(0)} y1="0" y2={frame.h} />
    <line class="zero" x1="0" x2={W} y1={sy(0)} y2={sy(0)} />
    {#each groups as g (g.author)}
      <g style:--c={g.color ?? "var(--color-text-muted)"} class:coloured={!!g.color}>
        <ellipse
          class="spread"
          cx={sx(g.x)}
          cy={sy(g.y)}
          rx={g.rx * frame.k}
          ry={g.ry * frame.k}
          transform="rotate({-g.angle} {sx(g.x)} {sy(g.y)})"
        />
        {#each points.filter((p) => p.author === g.author) as p (p.label)}
          <circle class="known" cx={sx(p.xy[0])} cy={sy(p.xy[1])} r="3.5">
            <title>{p.label}, {p.author}</title>
          </circle>
        {/each}
      </g>
    {/each}
    {#each samples as s (s.id)}
      <circle class="tested" style:--c={s.color} cx={sx(s.xy[0])} cy={sy(s.xy[1])} r="6">
        <title>{s.label}</title>
      </circle>
    {/each}
    {#each labels as l (l.key)}
      {#if l.moved}
        <line class="leader" style:--c={l.color ?? "var(--color-text-muted)"} x1={l.ax} y1={l.ay} x2={l.end.x} y2={l.end.y} />
      {/if}
    {/each}
    {#each labels as l (l.key)}
      <text class={l.cls} class:coloured={!!l.color} style:--c={l.color ?? "var(--color-text)"} x={l.x} y={l.y}
        >{l.text}</text
      >
    {/each}
    <text class="axis" x={W - 4} y={sy(0) - 6} text-anchor="end">LD1 · {pct(map.share[0])}</text>
    <text class="axis" x={sx(0) + 6} y="10">LD2 · {pct(map.share[1] ?? 0)}</text>
  </svg>
  <details>
    <summary>Details</summary>
    <p class="hint">
      Linear discriminant analysis: of all the ways to weigh the {model.centroids[0].length} words,
      LD1 is the one that pulls the author means furthest apart compared with how much each
      author's own texts vary, and LD2 is the best one left after that. The percentages are each
      axis's part of the spread between authors; whatever the remaining axes hold isn't shown.
      Small dots are the known texts, with an ellipse of one standard deviation around each author;
      big dots are the samples with no author. The known texts trained the axes, so their clusters
      look tighter than a new text by the same author would land.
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
    fill-opacity: 0.6;
  }

  .coloured .known {
    fill-opacity: 0.9;
  }

  .tested {
    fill: var(--c);
    stroke: var(--color-bg);
    stroke-width: var(--chart-stroke);
  }

  .author,
  .sample,
  .axis {
    font-size: var(--text-xs);
    fill: var(--color-text);
    paint-order: stroke;
    stroke: var(--color-bg);
    stroke-width: 3px;
    stroke-linejoin: round;
  }

  .author,
  .sample {
    text-anchor: middle;
    dominant-baseline: middle;
  }

  .author.coloured {
    fill: var(--c);
    font-weight: var(--weight-bold);
  }

  .sample {
    font-weight: var(--weight-bold);
  }

  .axis {
    fill: var(--color-text-muted);
  }

  .hint {
    margin: 0;
    font-size: var(--text-sm);
    color: var(--color-text-muted);
  }
</style>
