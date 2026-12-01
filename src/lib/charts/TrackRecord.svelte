<script lang="ts">
  import type { mfwCurve } from "../attribution";
  import { background } from "../background";
  import ChartCard from "../ui/ChartCard.svelte";

  type Props = {
    // The known texts' tokens by author, to rebuild the vocabulary at other sizes.
    known: Parameters<typeof mfwCurve>[0];
    // The vocabulary size the verdicts use.
    // The vocabulary size the verdicts use; null when they use the reference instead.
    current: number | null;
    authors: number;
  };
  let { known, current, authors }: Props = $props();

  // One leave-one-out per size is O(texts² × words): about 3.4 s for 210 texts of 2,000 words,
  // so the curve runs in the worker, which keeps the page responsive while it works.
  let curve = $state.raw<ReturnType<typeof mfwCurve> | null>(null);
  let busy = $state(false);
  const run = background("curve", (result) => {
    curve = result;
    busy = false;
  });
  $effect(() => {
    busy = true;
    run(known);
  });

  let box = $state(600);
  // Before layout (or while hidden) the box measures 0; keep the geometry positive.
  const W = $derived(Math.max(box, 360));
  const LEFT = 48;
  const CH = 160;
  const chance = $derived(1 / authors);
  const cx = (i: number) => LEFT + (i / Math.max(1, (curve?.length ?? 0) - 1)) * (W - LEFT - 16);
  const cy = (v: number) => 10 + (1 - v) * CH;
  const pct = (v: number) => `${Math.round(v * 100)}%`;

  const takeaway = $derived.by(() => {
    // Pending, the longest form of the sentence holds the takeaway's space.
    if (!curve) {
      const used = current === null ? "" : `; the ${current} the verdicts use get 100%`;
      return `Held-out texts go back to their author most often with the 1000 most frequent words (100% per author)${used}.`;
    }
    if (!curve.length) return "";
    const best = curve.reduce((a, b) => (b.balanced > a.balanced ? b : a));
    const now = curve.find((p) => p.size === current);
    const used = now ? `; the ${current} the verdicts use get ${pct(now.balanced)}` : "";
    return best.size === current
      ? `The ${current} most frequent words the verdicts use do best, ${pct(best.balanced)} per author.`
      : `Held-out texts go back to their author most often with the ${best.size} most frequent words (${pct(best.balanced)} per author)${used}.`;
  });
</script>

<ChartCard
  id="curve-title"
  title="Track record by vocabulary size"
  {takeaway}
  pending={!curve}
  updating={busy}
  figureHeight={CH + 40}
>
  {#if curve}
    <div bind:clientWidth={box}>
      <svg
        viewBox="0 0 {W} {CH + 40}"
        role="img"
        aria-label="Line chart. {curve.map((p) => `${p.size} words: ${pct(p.balanced)}`).join(', ')}."
      >
        {#each [0, 0.5, 1] as v (v)}
          <line class="grid" x1={cx(0)} x2={cx(curve.length - 1)} y1={cy(v)} y2={cy(v)} />
          <text class="axis" x={cx(0) - 8} y={cy(v)} text-anchor="end">{pct(v)}</text>
        {/each}
        <line class="chance" x1={cx(0)} x2={cx(curve.length - 1)} y1={cy(chance)} y2={cy(chance)} />
        <text class="axis" x={cx(curve.length - 1)} y={cy(chance) - 8} text-anchor="end"
          >guessing</text
        >
        <polyline class="curve" points={curve.map((p, i) => `${cx(i)},${cy(p.balanced)}`).join(" ")} />
        {#each curve as p, i (p.size)}
          {@const now = p.size === current}
          <circle class="point" cx={cx(i)} cy={cy(p.balanced)} r={now ? 6 : 3.5}>
            <title>{p.size} words: {pct(p.balanced)}</title>
          </circle>
          <text class="size" class:now x={cx(i)} y={CH + 32}>{p.size}</text>
        {/each}
      </svg>
    </div>
  {/if}
  {#snippet numbers()}
    {#if curve}
    <table>
      <thead>
        <tr><th scope="col">Words</th><th scope="col">Back to author</th><th scope="col">Per author</th></tr>
      </thead>
      <tbody>
        {#each curve as p (p.size)}
          <tr class:now={p.size === current}>
            <th scope="row">{p.size}</th><td>{p.correct} of {p.total}</td><td>{pct(p.balanced)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
  {/snippet}
  {#snippet howTo()}
    <p>
      The verdict's leave-one-out track record, with the vocabulary cut to each size (words along
      the bottom, share of held-out known texts that go back to their author, averaged per author,
      up the side).{current === null
        ? ""
        : ` The big dot is the ${current} words the verdicts use.`} The dashed line is guessing.
      The baseline is your known texts.
    </p>
    <p>
      Small lists miss signal; long ones let topic words in, and topic tells genre or subject rather
      than author. In a Federalist test 100 words did best (50 of 65 papers), and 500 fell to 40. If
      the curve peaks far from the big dot, read the verdicts with that in mind.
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

  .grid {
    stroke: var(--color-border);
  }

  .chance {
    stroke: var(--color-text-muted);
    stroke-dasharray: var(--chart-dash);
  }

  .curve {
    fill: none;
    stroke: var(--color-text);
    stroke-width: var(--chart-stroke);
  }

  .point {
    fill: var(--color-text);
    stroke: var(--color-surface);
    stroke-width: var(--chart-stroke);
  }

  .axis,
  .size {
    font-size: var(--text-xs);
    fill: var(--color-text-muted);
    dominant-baseline: middle;
  }

  .size {
    text-anchor: middle;
    fill: var(--color-text);
  }

  .now {
    font-weight: var(--weight-bold);
  }
</style>
