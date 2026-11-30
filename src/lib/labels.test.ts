import { describe, expect, it } from "vite-plus/test";
import { nearestOn, placeLabels } from "./labels";

const box = (x: number, y: number) => ({ x, y, w: 40, h: 12 });
const overlap = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.abs(a.x - b.x) < 40 && Math.abs(a.y - b.y) < 12;

describe("placeLabels", () => {
  it("leaves a lone label on its anchor", () => {
    expect(placeLabels([box(10, 10)])).toEqual([{ x: 10, y: 10 }]);
  });

  it("moves stacked labels apart, first come first served", () => {
    const out = placeLabels([box(0, 0), box(2, 1), box(1, -1), box(0, 0)]);
    expect(out[0]).toEqual({ x: 0, y: 0 });
    for (let i = 0; i < out.length; i++)
      for (let j = i + 1; j < out.length; j++) expect(overlap(out[i], out[j])).toBe(false);
  });

  it("keeps clear of obstacles", () => {
    const [p] = placeLabels([box(0, 0)], [{ x: 0, y: 0, w: 12, h: 12 }]);
    expect(overlap(p, { x: 0, y: 0 })).toBe(false);
  });

  it("ends a leader line on the box edge nearest the anchor", () => {
    expect(nearestOn(box(0, 20), 0, 0)).toEqual({ x: 0, y: 14 });
  });
});
