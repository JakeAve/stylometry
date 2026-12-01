<script lang="ts">
  import { tokens, type Baseline, type Tested } from "../attribution";
  import { background } from "../background";
  import { bootstrapTree, neighbours, type Node } from "../tree";
  import ChartCard from "../ui/ChartCard.svelte";
  import Swatch from "../ui/Swatch.svelte";

  type Known = { author: string; texts: { label: string; toks: string[] }[] }[];
  type Props = {
    known: Known;
    tested: Tested[];
    colorOf: (author: string) => string;
    baseline: Baseline;
    thin?: string[];
  };
  let { known, tested, colorOf, baseline, thin = [] }: Props = $props();

  // Drawn at the figure's own width, so one unit is one CSS pixel and labels keep their size.
  let box = $state(600);
  // Before layout (or while hidden) the box measures 0; keep the geometry positive.
  const W = $derived(Math.max(box, 360));
  const LABEL = 200;
  const ROW = 16;

  // About half a second for 200 texts, so it runs in the worker, which keeps the page responsive.
  // The tree keeps the texts it was built from, since the props may change while it runs.
  // Under 20 texts (about 25 ms) it is built here instead, so a small project never shows pending.
  const rows = $derived(known.reduce((n, a) => n + a.texts.length, 0) + tested.length);
  const inline = $derived(rows < 20);
  type Built = { tree: Node; known: Known; tested: Tested[] };
  let fromWorker = $state.raw<Built | null>(null);
  let busy = $state(false);
  let sentTested: Tested[] = [];
  const runTree = background("tree", (tree, [k]) => {
    if (!inline) fromWorker = { tree, known: k, tested: sentTested };
    busy = false;
  });
  $effect(() => {
    if (inline) return;
    busy = true;
    sentTested = tested;
    runTree(
      known,
      tested.map((t) => tokens(t.text)),
      baseline,
    );
  });
  const built = $derived<Built | null>(
    inline
      ? {
          tree: bootstrapTree(
            known,
            tested.map((t) => tokens(t.text)),
            baseline,
          ),
          known,
          tested,
        }
      : fromWorker,
  );
  const tree = $derived(built?.tree ?? null);
  // Leaves in the order `bootstrapTree` numbers them: known texts, then the tested ones.
  const leaves = $derived(
    built
      ? [
          ...built.known.flatMap((a) =>
            a.texts.map((t) => ({ label: t.label, author: a.author as string | null })),
          ),
          ...built.tested.map((t) => ({ label: t.label, author: null })),
        ]
      : [],
  );

  // Rows top to bottom in tree order; each group sits at its nesting depth, leaves all at the right.
  const drawn = $derived.by(() => {
    if (!tree) return null;
    const rows: { leaf: number; y: number }[] = [];
    const lines: { x1: number; y1: number; x2: number; y2: number }[] = [];
    const notes: { x: number; y: number; text: string }[] = [];
    const depth = (n: Node): number =>
      n.children.length ? 1 + Math.max(...n.children.map(depth)) : 0;
    const step = (W - LABEL - 8) / depth(tree);
    const end = W - LABEL - 4;
    const place = (n: Node, d: number): number => {
      if (n.leaf !== undefined) {
        const y = (rows.length + 0.5) * ROW;
        rows.push({ leaf: n.leaf, y });
        return y;
      }
      const x = d * step;
      const ys = n.children.map((c) => {
        const y = place(c, d + 1);
        lines.push({ x1: x, y1: y, x2: c.leaf === undefined ? (d + 1) * step : end, y2: y });
        return y;
      });
      lines.push({ x1: x, y1: ys[0], x2: x, y2: ys.at(-1)! });
      const y = (ys[0] + ys.at(-1)!) / 2;
      if (n.support < 1) notes.push({ x, y, text: `${Math.round(n.support * 100)}%` });
      return y;
    };
    place(tree, 0);
    return { rows, lines, notes, h: rows.length * ROW };
  });

  // Who each text with no author is grouped with first, by author; with no known texts, by name.
  const takeaway = $derived.by(() => {
    // Pending, a sentence of the same shape with stand-ins holds the takeaway's space.
    if (!tree || !built) {
      const a = known.map((k) => k.author).reduce((x, y) => (y.length > x.length ? y : x), "");
      const n = rows - tested.length;
      return tested.length
        ? tested.map((t) => `${t.label} is grouped first with 00 ${a} texts and 00 ${a} texts`).join("; ") + "."
        : `${n} of ${n} known texts are grouped first only with texts by their own author.`;
    }
    const nKnown = leaves.length - built.tested.length;
    if (!built.tested.length) {
      const own = leaves.filter((leaf, l) =>
        {
          const with_ = neighbours(tree, l, () => true);
          return with_.length > 0 && with_.every((o) => leaves[o].author === leaf.author);
        },
      ).length;
      return `${own} of ${nKnown} known texts are grouped first only with texts by their own author.`;
    }
    return (
      built.tested
        .map((t, i) => {
          const with_ = neighbours(tree, nKnown + i, (l) => (nKnown ? l < nKnown : true));
          if (!with_.length) return `${t.label} isn't grouped with any ${nKnown ? "known " : ""}text`;
          if (!nKnown)
            return `${t.label} is grouped first with ${with_.map((l) => leaves[l].label).join(", ")}`;
          if (with_.length <= 3)
            return `${t.label} is grouped first with ${with_.map((l) => `${leaves[l].label} (${leaves[l].author})`).join(", ")}`;
          const counts = new Map<string, number>();
          for (const l of with_) counts.set(leaves[l].author!, (counts.get(leaves[l].author!) ?? 0) + 1);
          const parts = [...counts]
            .sort((a, b) => b[1] - a[1])
            .map(([a, n]) => `${n} ${a} text${n === 1 ? "" : "s"}`);
          return `${t.label} is grouped first with ${parts.join(" and ")}`;
        })
        .join("; ") + "."
    );
  });
  const authors = $derived(known.map((a) => a.author));
</script>

<ChartCard
  id="tree-title"
  title="Which texts group together"
  {takeaway}
  provisional={thin.length > 0}
  pending={!drawn}
  updating={busy}
  figureHeight={rows * ROW}
>
  {#if drawn}
    <div bind:clientWidth={box}>
      <svg
        viewBox="0 0 {W} {drawn.h}"
        role="img"
        aria-label="Tree grouping the known texts and texts with no author by word-frequency profile."
      >
        {#each drawn.lines as l, i (i)}
          <line class="branch" x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} />
        {/each}
        {#each drawn.notes as n, i (i)}
          <text class="support" x={n.x - 3} y={n.y - 3}>{n.text}</text>
        {/each}
        {#each drawn.rows as r (r.leaf)}
          {@const leaf = leaves[r.leaf]}
          <circle
            class="leaf-dot"
            class:tested={!leaf.author}
            class:thin={!!leaf.author && thin.includes(leaf.author)}
            style:--c={leaf.author ? colorOf(leaf.author) : undefined}
            cx={W - LABEL + 4}
            cy={r.y}
            r="3.5"
          />
          <text class="leaf" class:tested={!leaf.author} x={W - LABEL + 12} y={r.y}
            ><title>{leaf.label}{leaf.author ? `, ${leaf.author}` : ""}</title>{leaf.label}</text
          >
        {/each}
      </svg>
    </div>
  {/if}
  {#snippet legend()}
    {#each authors as a (a)}<span
        ><Swatch color={colorOf(a)} dashed={thin.includes(a)} /> {a}</span
      >{/each}
    {#if tested.length}<span><Swatch hollow /> No author</span>{/if}
  {/snippet}
  {#snippet howTo()}
    <p>
      Eder's bootstrap consensus tree, as in R's stylo. The texts are clustered ten times (Ward's
      method on Cosine Delta), {baseline === "batch"
        ? "using the 100, 200, … up to 1,000 most frequent words of the known texts, each scored against the known texts' mean and spread (the baseline)"
        : "using the 100, 200 and 300 most common words of the reference corpus, each scored against its mean and spread (the baseline)"}. Only groupings
      that more than half of those runs make are drawn; a percentage marks a grouping that not every
      run makes. Where the runs disagree, a branch splits into many at once.
    </p>
    <p>
      A group that holds from 100 words to 1,000 doesn't depend on how many words were picked.
      Branch lengths mean nothing here, only who is grouped with whom.
    </p>
  {/snippet}
</ChartCard>

<style>
  svg {
    display: block;
    width: 100%;
    height: auto;
  }

  .branch {
    stroke: var(--color-text-muted);
  }

  .support {
    fill: var(--color-text-muted);
    font-size: var(--text-xs);
    text-anchor: end;
  }

  .leaf {
    fill: var(--color-text);
    font-size: var(--text-xs);
    dominant-baseline: middle;
  }

  .leaf-dot {
    fill: var(--c);
  }

  .leaf-dot.thin {
    fill-opacity: 0.35;
    stroke: var(--c);
    stroke-dasharray: 2 1.5;
  }

  .leaf-dot.tested {
    fill: var(--color-surface);
    stroke: var(--color-text);
    stroke-width: var(--chart-stroke);
  }

  .leaf.tested {
    font-weight: var(--weight-bold);
  }
</style>
