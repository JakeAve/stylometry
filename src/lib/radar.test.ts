import { describe, expect, it } from "vite-plus/test";
import { radarPoints } from "./radar";

describe("radarPoints", () => {
  it("puts 8 zeros at half radius", () => {
    const pts = radarPoints(Array(8).fill(0), 100);
    expect(pts).toHaveLength(8);
    for (const p of pts) expect(Math.hypot(p.x, p.y)).toBeCloseTo(50);
  });

  it("clips +5 to the full radius and null to the centre ring", () => {
    const [a, b, c] = radarPoints([5, -5, null], 100);
    expect(Math.hypot(a.x, a.y)).toBeCloseTo(100);
    expect(Math.hypot(b.x, b.y)).toBeCloseTo(0);
    expect(Math.hypot(c.x, c.y)).toBeCloseTo(50);
  });

  it("points the first axis straight up and the second clockwise", () => {
    const [first, second] = radarPoints([3, 3, 3, 3], 100);
    expect(first.x).toBeCloseTo(0);
    expect(first.y).toBeCloseTo(-100);
    expect(second.x).toBeCloseTo(100);
    expect(second.y).toBeCloseTo(0);
  });
});
