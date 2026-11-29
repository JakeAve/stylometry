<script lang="ts">
  import { radarPoints } from "./radar";

  type Props = {
    axes: { label: string; z: number | null }[];
    overlay?: (number | null)[];
    overlayLabel?: string;
  };
  let { axes, overlay, overlayLabel }: Props = $props();

  const R = 130;
  const RINGS = [-2, 0, 2];
  const path = (zs: (number | null)[]) =>
    radarPoints(zs, R)
      .map((p) => `${p.x},${p.y}`)
      .join(" ");

  const zs = $derived(axes.map((a) => a.z));
  const spokes = $derived(radarPoints(Array(axes.length).fill(3), R));
  const labels = $derived(radarPoints(Array(axes.length).fill(3), R + 12));

  const summary = $derived.by(() => {
    const unusual = axes
      .filter((a): a is { label: string; z: number } => a.z !== null)
      .sort((a, b) => Math.abs(b.z) - Math.abs(a.z))
      .slice(0, 2)
      .map((a) => `${a.label} (z ${a.z > 0 ? "+" : ""}${a.z.toFixed(1)})`);
    return unusual.length
      ? `Style radar. Most unusual axes: ${unusual.join(", ")}.`
      : "Style radar. Not enough text for any axis.";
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
    <polygon class="text" points={path(zs)} />
    {#each axes as a, i (a.label)}
      {@const p = labels[i]}
      <text
        class="label"
        x={p.x}
        y={p.y}
        text-anchor={anchor(p.x)}
        dominant-baseline={p.y < -R ? "auto" : p.y > R ? "hanging" : "middle"}
      >
        {a.label}
        {#if a.z === null}<tspan class="missing" x={p.x} dy="1.2em">not enough text</tspan>{/if}
      </text>
    {/each}
  </svg>
  {#if overlay}
    <figcaption>
      <span class="key text-key"></span> This text
      <span class="key overlay-key"></span>
      {overlayLabel} mean
    </figcaption>
  {/if}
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
    fill: var(--color-accent);
    fill-opacity: var(--chart-fill-opacity);
    stroke: var(--color-accent);
    stroke-width: var(--chart-stroke);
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
    align-items: center;
    gap: var(--space-2);
    justify-content: center;
    font-size: var(--text-sm);
    color: var(--color-text-muted);
  }

  .key {
    display: inline-block;
    width: var(--space-5);
    border-top: var(--chart-stroke) solid var(--color-accent);
  }

  .overlay-key {
    margin-left: var(--space-3);
    border-top-style: dashed;
    border-top-color: var(--color-text);
  }
</style>
