// Eigen-decomposition of a symmetric matrix by cyclic Jacobi rotations.
// `vectors[i]` is the unit eigenvector for `values[i]`, largest value first.
export function eigSym(a: number[][]): { values: number[]; vectors: number[][] } {
  // Flat typed arrays: nested arrays made a 300-word map take over a second per solve.
  // `vt` holds the eigenvectors as rows, so each rotation touches two contiguous rows of it.
  const n = a.length;
  const m = Float64Array.from(a.flat());
  const vt = new Float64Array(n * n);
  for (let i = 0; i < n; i++) vt[i * n + i] = 1;
  let total = 0;
  for (let i = 0; i < n * n; i++) total += m[i] * m[i];
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += m[p * n + q] ** 2;
    if (off <= 1e-24 * total) break;
    for (let p = 0; p < n; p++)
      for (let q = p + 1; q < n; q++) {
        const apq = m[p * n + q];
        if (!apq) continue;
        const theta = (m[q * n + q] - m[p * n + p]) / (2 * apq);
        const t = (theta < 0 ? -1 : 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        const P = p * n,
          Q = q * n;
        // Symmetric update (Numerical Recipes' jacobi): rows p and q, mirrored into the columns.
        for (let k = 0; k < n; k++) {
          if (k !== p && k !== q) {
            const kp = m[P + k];
            const kq = m[Q + k];
            m[P + k] = m[k * n + p] = c * kp - s * kq;
            m[Q + k] = m[k * n + q] = s * kp + c * kq;
          }
          const vp = vt[P + k];
          const vq = vt[Q + k];
          vt[P + k] = c * vp - s * vq;
          vt[Q + k] = s * vp + c * vq;
        }
        m[P + p] -= t * apq;
        m[Q + q] += t * apq;
        m[P + q] = m[Q + p] = 0;
      }
  }
  return Array.from({ length: n }, (_, i) => ({
    value: m[i * n + i],
    vector: Array.from(vt.subarray(i * n, i * n + n)),
  }))
    .sort((x, y) => y.value - x.value)
    .reduce((o, e) => (o.values.push(e.value), o.vectors.push(e.vector), o), {
      values: [] as number[],
      vectors: [] as number[][],
    });
}

export type Lda = {
  // Each axis is a weight per feature; `share` is its part of the between-author spread.
  axes: number[][];
  share: number[];
  centre: number[];
};

const mean = (rows: number[][]) =>
  rows[0].map((_, j) => rows.reduce((s, r) => s + r[j], 0) / rows.length);

// Fisher's linear discriminants: the directions that spread the author means furthest apart
// relative to the scatter of texts around their own author's mean. Every author counts the
// same in the between-author spread, as in `fit`.
// The within-author scatter is shrunk toward a diagonal, since there are about as many
// features as texts and the raw estimate overfits.
// ponytail: fixed shrinkage, pick it by leave-one-out if the map looks too tidy.
export function lda(xs: number[][], labels: string[], dims = 2, shrink = 0.5): Lda {
  const p = xs[0].length;
  const authors = [...new Set(labels)];
  const means = authors.map((a) => mean(xs.filter((_, i) => labels[i] === a)));
  const centre = mean(means);
  const within = Array.from({ length: p }, () => Array.from({ length: p }, () => 0));
  xs.forEach((x, i) => {
    const mu = means[authors.indexOf(labels[i])];
    const d = x.map((v, j) => v - mu[j]);
    for (let j = 0; j < p; j++) for (let k = 0; k < p; k++) within[j][k] += d[j] * d[k];
  });
  const dof = Math.max(1, xs.length - authors.length);
  const diag = within.reduce((s, r, j) => s + r[j], 0) / dof / p || 1;
  for (let j = 0; j < p; j++)
    for (let k = 0; k < p; k++)
      within[j][k] = (1 - shrink) * (within[j][k] / dof) + (j === k ? shrink * diag : 0);

  // Whiten the within-author scatter, then find the main directions of the author means.
  const w = eigSym(within);
  const white = w.vectors.map((u, i) => u.map((x) => x / Math.sqrt(w.values[i])));
  const ms = means.map((mu) =>
    white.map((u) => u.reduce((s, x, j) => s + x * (mu[j] - centre[j]), 0)),
  );
  const between = white.map((_, j) =>
    white.map((_, k) => ms.reduce((s, m) => s + m[j] * m[k], 0) / authors.length),
  );
  const b = eigSym(between);
  const sum = b.values.reduce((s, x) => s + Math.max(0, x), 0) || 1;
  const axes = b.vectors
    .slice(0, dims)
    .map((e) => centre.map((_, j) => white.reduce((s, u, i) => s + u[j] * e[i], 0)));
  return { axes, share: b.values.slice(0, dims).map((x) => Math.max(0, x) / sum), centre };
}

export const project = (l: Lda, x: number[]) =>
  l.axes.map((a) => a.reduce((s, w, j) => s + w * (x[j] - l.centre[j]), 0));

// Principal components: the directions of greatest spread across all texts, labels unseen.
// Rows are scaled to length 1 first (see `unit`), so map distance follows Cosine Delta.
// `share` is each axis's part of the total variance.
export function pca(xs: number[][], dims = 2): Lda {
  const us = xs.map(unit);
  const centre = mean(us);
  const ds = us.map((u) => u.map((v, j) => v - centre[j]));
  const cov = centre.map((_, j) =>
    centre.map((_, k) => ds.reduce((s, d) => s + d[j] * d[k], 0) / Math.max(1, ds.length - 1)),
  );
  const e = eigSym(cov);
  const total = e.values.reduce((s, x) => s + Math.max(0, x), 0) || 1;
  return {
    axes: e.vectors.slice(0, dims),
    share: e.values.slice(0, dims).map((x) => Math.max(0, x) / total),
    centre,
  };
}

export const unit = (x: number[]) => {
  const n = Math.hypot(...x);
  return n ? x.map((v) => v / n) : x;
};

// The mean of 2-D points and their one-standard-deviation ellipse: radii along its axes and the
// angle of the first, in degrees.
export function spread(ps: number[][]) {
  const [x, y] = [0, 1].map((k) => ps.reduce((s, p) => s + p[k], 0) / ps.length);
  const n = Math.max(1, ps.length - 1);
  const sxx = ps.reduce((s, p) => s + (p[0] - x) ** 2, 0) / n;
  const syy = ps.reduce((s, p) => s + (p[1] - y) ** 2, 0) / n;
  const sxy = ps.reduce((s, p) => s + (p[0] - x) * (p[1] - y), 0) / n;
  const half = (sxx + syy) / 2;
  const root = Math.sqrt(((sxx - syy) / 2) ** 2 + sxy ** 2);
  return {
    x,
    y,
    rx: Math.sqrt(half + root),
    ry: Math.sqrt(Math.max(0, half - root)),
    angle: (Math.atan2(2 * sxy, sxx - syy) / 2) * (180 / Math.PI),
  };
}
