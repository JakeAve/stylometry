import { candidatesFrom, countVocab, fit, zs, type Baseline, type Counts } from "./attribution";
import { referenceWords } from "./reference";
import { unit } from "./lda";

// Ward clustering (R's ward.D, as stylo uses) on a distance matrix, by Lance–Williams updates.
// Returns every merged group as its sorted leaf indices, in merge order; the last is all leaves.
// ponytail: naive O(n³), fine to a few hundred texts; nearest-neighbour chains if it gets slow.
export function ward(d: number[][]): number[][] {
  const dist = d.map((r) => [...r]);
  const groups = d.map((_, i) => [i]);
  const live = d.map((_, i) => i);
  const out: number[][] = [];
  while (live.length > 1) {
    let best = [0, 1];
    for (let a = 0; a < live.length; a++)
      for (let b = a + 1; b < live.length; b++)
        if (dist[live[a]][live[b]] < dist[live[best[0]]][live[best[1]]]) best = [a, b];
    const [i, j] = [live[best[0]], live[best[1]]];
    const [ni, nj] = [groups[i].length, groups[j].length];
    for (const k of live) {
      if (k === i || k === j) continue;
      const nk = groups[k].length;
      dist[i][k] = dist[k][i] =
        ((ni + nk) * dist[i][k] + (nj + nk) * dist[j][k] - nk * dist[i][j]) / (ni + nj + nk);
    }
    groups[i] = [...groups[i], ...groups[j]].sort((x, y) => x - y);
    out.push(groups[i]);
    live.splice(best[1], 1);
  }
  return out;
}

export type Node = { leaf?: number; support: number; children: Node[] };

// Majority-rule consensus: a group is kept when more than half the runs made it. Groups that
// each pass that bar always nest, so they form one tree, with a node of many children wherever
// the runs disagree.
export function consensus(runs: number[][][], n: number): Node {
  const seen = new Map<string, { leaves: number[]; count: number }>();
  for (const run of runs)
    for (const g of run) {
      if (g.length === n) continue;
      const key = g.join();
      const e = seen.get(key) ?? { leaves: g, count: 0 };
      e.count++;
      seen.set(key, e);
    }
  const kept = [...seen.values()]
    .filter((e) => e.count > runs.length / 2)
    .sort((a, b) => b.leaves.length - a.leaves.length);
  const build = (leaves: number[], support: number, inside: typeof kept): Node => {
    const children: Node[] = [];
    const left = new Set(leaves);
    for (const c of inside) {
      if (!c.leaves.every((l) => left.has(l))) continue;
      c.leaves.forEach((l) => left.delete(l));
      const deeper = inside.filter((o) => o !== c && o.leaves.length < c.leaves.length);
      children.push(build(c.leaves, c.count / runs.length, deeper));
    }
    for (const l of left) children.push({ leaf: l, support: 1, children: [] });
    return { support, children };
  };
  return build(
    Array.from({ length: n }, (_, i) => i),
    1,
    kept,
  );
}

const dot = (a: number[], b: number[]) => {
  let s = 0;
  for (let j = 0; j < a.length; j++) s += a[j] * b[j];
  return s;
};

const SIZES = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000];

// Leaves are the known texts in order, then the tested ones. Each run takes the top `size` words
// of the known texts (or of the reference corpus), z-scores them as `fit` does and clusters on
// Cosine Delta. The reference baseline needs no known texts at all.
// A text with no variation at all (zero vector) sits at distance 1 from everything.
export function bootstrapTree(
  known: { author: string; texts: { label: string; toks: string[] }[] }[],
  tested: string[][],
  baseline: Baseline = "batch",
): Node {
  const all = candidatesFrom(known, baseline === "batch" ? SIZES.at(-1) : undefined, baseline);
  const counts: Counts[] = [...all.texts, ...tested.map((t) => countVocab(t, all.vocab))];
  const sizes = SIZES.filter((s) => s <= all.vocab.length);
  const runs = (sizes.length ? sizes : [all.vocab.length]).map((s) => {
    const cut = <C extends Counts>(c: C): C => ({ ...c, counts: c.counts.slice(0, s) });
    const model =
      baseline === "batch" ? fit(all.texts.map(cut)) : { ...referenceWords(s), baseline };
    // Cosine Delta, with each vector's length worked out once rather than per pair.
    const z = counts.map((c) => unit(zs(model, cut(c))));
    const d = z.map(() => z.map(() => 0));
    for (let i = 0; i < z.length; i++)
      for (let j = i + 1; j < z.length; j++) d[i][j] = d[j][i] = 1 - dot(z[i], z[j]);
    return ward(d);
  });
  return consensus(runs, counts.length);
}

// The leaves in the smallest group that holds `leaf` and at least one leaf `known` accepts: who a
// text is grouped with. Empty when only the root holds them.
export function neighbours(tree: Node, leaf: number, known: (leaf: number) => boolean): number[] {
  const leaves = (n: Node): number[] =>
    n.leaf !== undefined ? [n.leaf] : n.children.flatMap(leaves);
  const path: Node[] = [];
  const find = (n: Node): boolean => n.leaf === leaf || (n.children.some(find) && !!path.push(n));
  find(tree);
  // `path` runs from the leaf's parent up to the root.
  for (const n of path.slice(0, -1)) {
    const others = leaves(n).filter((l) => l !== leaf && known(l));
    if (others.length) return others;
  }
  return [];
}
