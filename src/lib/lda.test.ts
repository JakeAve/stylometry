import { describe, expect, it } from "vite-plus/test";
import { eigSym, lda, project } from "./lda";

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
});
