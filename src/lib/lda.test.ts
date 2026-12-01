import { describe, expect, it } from "vite-plus/test";
import { eigSym, lda, pca, project, spread, unit } from "./lda";

describe("lda", () => {
  it("decomposes a symmetric matrix", () => {
    const a = [
      [4, 1, 2],
      [1, 3, 0],
      [2, 0, 5],
    ];
    const { values, vectors } = eigSym(a);
    expect(values[0]).toBeGreaterThan(values[2]);
    vectors.forEach((v, i) =>
      a.forEach((row, j) =>
        expect(row.reduce((s, x, k) => s + x * v[k], 0)).toBeCloseTo(values[i] * v[j], 9),
      ),
    );
  });

  it("puts the axis along the feature that separates authors, not the noisy one", () => {
    // Feature 0 splits A from B; feature 1 is large noise shared by both.
    const xs = [
      [1, 5],
      [1.2, -5],
      [0.9, 4],
      [-1, -4],
      [-1.1, 5],
      [-0.8, -5],
    ];
    const labels = ["A", "A", "A", "B", "B", "B"];
    const l = lda(xs, labels, 1, 0);
    expect(Math.abs(l.axes[0][0])).toBeGreaterThan(10 * Math.abs(l.axes[0][1]));
    const [a] = project(l, [1, 0]);
    const [b] = project(l, [-1, 0]);
    expect(Math.sign(a)).toBe(-Math.sign(b));
    expect(l.share[0]).toBeCloseTo(1);
  });

  it("finds the main spread without labels", () => {
    // Two clusters along feature 0; feature 1 is small noise. PCA never sees which is which.
    const xs = [
      [3, 1, 0.1],
      [3.2, 1, -0.1],
      [2.9, 1, 0],
      [-3, 1, 0.1],
      [-3.1, 1, -0.1],
      [-2.8, 1, 0],
    ];
    const p = pca(xs, 2);
    const left = project(p, unit(xs[0]))[0];
    const right = project(p, unit(xs[3]))[0];
    expect(Math.sign(left)).toBe(-Math.sign(right));
    expect(Math.abs(p.axes[0][0])).toBeGreaterThan(Math.abs(p.axes[0][2]));
    expect(p.share[0]).toBeGreaterThan(0.9);
  });

  it("fits a spread ellipse along the points' long axis", () => {
    // Points on the line y = x: all spread along 45°, none across it.
    const e = spread([
      [0, 0],
      [1, 1],
      [2, 2],
    ]);
    expect([e.x, e.y]).toEqual([1, 1]);
    expect(e.angle).toBeCloseTo(45);
    expect(e.rx).toBeCloseTo(Math.SQRT2);
    expect(e.ry).toBeCloseTo(0);
  });
});
