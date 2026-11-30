<script lang="ts">
  import { radarPoints } from "./radar";

  // `slot` picks the series colour (1–4) and stays with the text, not its position in the list.
  export type Series = { label: string; slot: number; zs: (number | null)[] };

  type Props = {
    axes: string[];
    series: Series[];
    overlay?: (number | null)[];
    overlayLabel?: string;
  };
  let { axes, series, overlay, overlayLabel }: Props = $props();

  const R = 130;
  const RINGS = [-2, 0, 2];
  const path = (zs: (number | null)[]) =>
    radarPoints(zs, R)
      .map((p) => `${p.x},${p.y}`)
      .join(" ");

  const spokes = $derived(radarPoints(Array(axes.length).fill(3), R));
  const labels = $derived(radarPoints(Array(axes.length).fill(3), R + 12));
  const missing = $derived(axes.map((_, i) => series.some((s) => s.zs[i] === null)));

  const summary = $derived.by(() => {
    const parts = series.map((s) => {
      const unusual = s.zs
        .map((z, i) => ({ label: axes[i], z }))
        .filter((a): a is { label: string; z: number } => a.z !== null)
        .sort((a, b) => Math.abs(b.z) - Math.abs(a.z))
        .slice(0, 2)
        .map((a) => `${a.label} (z ${a.z > 0 ? "+" : ""}${a.z.toFixed(1)})`);
      return `${s.label}: ${unusual.join(", ") || "not enough text"}`;
    });
    return `Style radar. Most unusual axes. ${parts.join("; ")}.`;
  });

  const anchor = (x: number) => (Math.abs(x) < 1 ? "middle" : x > 0 ? "start" : "end");
</script>

<figure>
  <svg viewBox="-300 -160 600 340" role="img" aria-label={summary}>
    {#each RINGS as z (z)}
      <polygon class="ring" class:mean={z === 0} points={path(Array(axes.length).fill(z))} />
    {/each}
    {#each spokes as p, i (i)}
      <line class="ring" x1="0" y1="0" x2={p.x} y2={p.y} />
    {/each}
    {#each RINGS as z (z)}
      <text class="tick" x="3" y={radarPoints([z], R)[0].y}>{z > 0 ? "+" : ""}{z}</text>
    {/each}
    {#if overlay}
      <polygon class="overlay" points={path(overlay)} />
    {/if}
    {#each series as s (s.slot)}
      <polygon class="text" style:--c="var(--series-{s.slot})" points={path(s.zs)}>
        <title>{s.label}</title>
      </polygon>
    {/each}
    {#each axes as label, i (label)}
      {@const p = labels[i]}
      <text
        class="label"
        x={p.x}
        y={p.y}
        text-anchor={anchor(p.x)}
        dominant-baseline={p.y < -R ? "auto" : p.y > R ? "hanging" : "middle"}
      >
        {label}
        {#if missing[i]}<tspan class="missing" x={p.x} dy="1.2em">not enough text</tspan>{/if}
      </text>
    {/each}
  </svg>
  <figcaption>
    {#each series as s (s.slot)}
      <span><span class="key" style:--c="var(--series-{s.slot})"></span>{s.label}</span>
    {/each}
    {#if overlay}
      <span><span class="key overlay-key"></span>{overlayLabel} mean</span>
    {/if}
  </figcaption>
</figure>

<style>
  figure {
    margin: 0;
  }

  svg {
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
  }

  .ring {
    fill: none;
    stroke: var(--color-border);
    stroke-width: var(--border-width);
  }

  .ring.mean {
    stroke: var(--color-text-muted);
  }

  .text {
    fill: var(--c);
    fill-opacity: var(--chart-fill-opacity);
    stroke: var(--c);
    stroke-width: var(--chart-stroke);
    stroke-linejoin: round;
  }

  .overlay {
    fill: none;
    stroke: var(--color-text);
    stroke-width: var(--chart-stroke);
    stroke-dasharray: var(--chart-dash);
  }

  .label {
    fill: var(--color-text);
    font-size: var(--text-xs);
  }

  .missing,
  .tick {
    fill: var(--color-text-muted);
    font-size: var(--text-xs);
  }

  figcaption {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-4);
    justify-content: center;
    font-size: var(--text-sm);
    color: var(--color-text-muted);
  }

  .key {
    display: inline-block;
    width: var(--space-5);
    margin-right: var(--space-2);
    vertical-align: middle;
    border-top: var(--chart-stroke) solid var(--c);
  }

  .overlay-key {
    border-top-style: dashed;
    border-top-color: var(--color-text);
  }
</style>
