import { describe, expect, it } from "vite-plus/test";
import { reference } from "./reference";
import { bootstrapTree, consensus, neighbours, ward, type Node } from "./tree";

describe("tree", () => {
  it("joins the two closest points first", () => {
    // Points on a line at 0, 1, 5 and 5.5.
    const xs = [0, 1, 5, 5.5];
    const merges = ward(xs.map((a) => xs.map((b) => Math.abs(a - b))));
    expect(merges[0]).toEqual([2, 3]);
    expect(merges[1]).toEqual([0, 1]);
    expect(merges.at(-1)).toEqual([0, 1, 2, 3]);
  });

  it("keeps groups most runs make and drops one only a minority makes", () => {
    const all = [0, 1, 2, 3];
    const runs = [
      [[0, 1], [2, 3], all],
      [[0, 1], [2, 3], all],
      [[0, 1], [0, 1, 2], all],
    ];
    const groups = consensus(runs, 4).children.map((c) => ({
      leaves: c.children.map((l) => l.leaf),
      support: c.support,
    }));
    // [0, 1, 2] is in one run of three, so it isn't drawn.
    expect(groups).toEqual([
      { leaves: [0, 1], support: 1 },
      { leaves: [2, 3], support: 2 / 3 },
    ]);
  });

  it("finds the smallest group a leaf shares with a known leaf", () => {
    const leaf = (l: number): Node => ({ leaf: l, support: 1, children: [] });
    const group = (...children: Node[]): Node => ({ support: 1, children });
    // ((0, 1), ((2, 4), 3)): 4 is grouped with 2 first, then 3.
    const tree = group(group(leaf(0), leaf(1)), group(group(leaf(2), leaf(4)), leaf(3)));
    expect(neighbours(tree, 4, (l) => l < 4)).toEqual([2]);
    expect(neighbours(tree, 4, (l) => l !== 2 && l < 4)).toEqual([3]);
    // Grouped with no known leaf below the root.
    expect(neighbours(group(leaf(0), leaf(1)), 1, (l) => l === 0)).toEqual([]);
  });

  it("groups texts with no author at all on the reference baseline", () => {
    const rv = reference.words.vocab;
    const text = (marker: string) =>
      [...Array(200)].map((_, i) => rv[i % 10]).concat(Array(20).fill(marker));
    const tree = bootstrapTree([], [text(rv[40]), text(rv[40]), text(rv[41])], "reference");
    expect(neighbours(tree, 0, () => true)).toEqual([1]);
  });
});
