import { describe, expect, it } from "vite-plus/test";
import { consensus, ward } from "./tree";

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
});
