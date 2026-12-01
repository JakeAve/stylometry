<script lang="ts">
  import { tokens } from "./attribution";
  import { background } from "./background";
  import type { Node } from "./tree";

  type Props = {
    known: { author: string; texts: { label: string; toks: string[] }[] }[];
    tested: { id: number; label: string; color: string; text: string }[];
    // An author's colour, or undefined to draw them grey.
    colorOf: (author: string) => string | undefined;
  };
  let { known, tested, colorOf }: Props = $props();

  const W = 600;
  const LABEL = 170;
  const ROW = 14;

  // About half a second for 200 texts, so it runs in a worker, and only while the tree is open.
  // The tree keeps the texts it was built from, since the props may change while it runs.
  let open = $state(false);
  let built = $state.raw<{ tree: Node; known: Props["known"]; tested: Props["tested"] } | null>(null);
  let busy = $state(false);
  let sentTested: Props["tested"] = [];
  const runTree = background("tree", (tree, [k]) => {
    built = { tree, known: k, tested: sentTested };
    busy = false;
  });
  $effect(() => {
    if (!open) return;
    busy = true;
    sentTested = tested;
    runTree(
      known,
      tested.map((t) => tokens(t.text)),
    );
  });
  const tree = $derived(built?.tree ?? null);
  // Leaves in the order `bootstrapTree` numbers them: known texts, then the tested ones.
  const leaves = $derived(
    built
      ? [
          ...built.known.flatMap((a) =>
            a.texts.map((t) => ({ label: t.label, color: colorOf(a.author), title: `${t.label}, ${a.author}`, tested: false })),
          ),
          ...built.tested.map((t) => ({ label: t.label, color: t.color, title: t.label, tested: true })),
        ]
      : [],
  );

  // Rows top to bottom in tree order; each group sits at its nesting depth, leaves all at the right.
  const drawn = $derived.by(() => {
    if (!tree) return null;
    const rows: { leaf: number; y: number }[] = [];
    const lines: { x1: number; y1: number; x2: number; y2: number }[] = [];
    const notes: { x: number; y: number; text: string }[] = [];
    const depth = (n: Node): number => (n.children.length ? 1 + Math.max(...n.children.map(depth)) : 0);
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
</script>

<section aria-labelledby="tree-title">
  <h3 id="tree-title">Consensus tree</h3>
  <details bind:open>
    <summary>Show tree ({known.reduce((n, a) => n + a.texts.length, 0) + tested.length} texts)</summary>
    {#if busy}<p class="hint" aria-live="polite">{built ? "Updating…" : "Working it out…"}</p>{/if}
    {#if drawn}
      <svg
        viewBox="0 0 {W} {drawn.h}"
        role="img"
        aria-label="Tree grouping the known texts and samples by word-frequency profile."
      >
        {#each drawn.lines as l, i (i)}
          <line class="branch" x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} />
        {/each}
        {#each drawn.notes as n, i (i)}
          <text class="support" x={n.x - 3} y={n.y - 3}>{n.text}</text>
        {/each}
        {#each drawn.rows as r (r.leaf)}
          {@const leaf = leaves[r.leaf]}
          <text
            class="leaf"
            class:tested={leaf.tested}
            style:--c={leaf.color ?? "var(--color-text-muted)"}
            x={W - LABEL}
            y={r.y}><title>{leaf.title}</title>{leaf.label}</text
          >
        {/each}
      </svg>
    {/if}
  </details>
  <details>
    <summary>Details</summary>
    <p class="hint">
      Eder's bootstrap consensus tree, as in R's stylo. The texts are clustered ten times (Ward's
      method on Cosine Delta), using the 100, 200, … up to 1,000 most frequent words of the known
      texts. Only groupings that more than half of those runs make are drawn; a percentage marks a
      grouping that not every run makes. Where the runs disagree, a branch splits into many at once.
      A group that holds from 100 words to 1,000 doesn't depend on how many words were picked.
      Branch lengths mean nothing here, only who is grouped with whom.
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

  summary {
    font-size: var(--text-sm);
  }

  svg {
    display: block;
    width: 100%;
    height: auto;
    margin-top: var(--space-2);
  }

  .branch {
    stroke: var(--color-text-muted);
    stroke-width: 1;
  }

  .support {
    fill: var(--color-text-muted);
    font-size: var(--text-xs);
    text-anchor: end;
  }

  .leaf {
    fill: var(--c);
    font-size: var(--text-xs);
    dominant-baseline: middle;
  }

  .leaf.tested {
    font-weight: var(--weight-bold);
  }

  .hint {
    margin: 0;
    font-size: var(--text-sm);
    color: var(--color-text-muted);
  }
</style>
