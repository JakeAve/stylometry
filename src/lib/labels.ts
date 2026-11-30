export type Box = { x: number; y: number; w: number; h: number };

const hits = (a: Box, b: Box) =>
  Math.abs(a.x - b.x) * 2 < a.w + b.w && Math.abs(a.y - b.y) * 2 < a.h + b.h;

// Spiral of offsets, nearest first: on the anchor, then rings of eight directions.
const DIRS = [
  [0, -1],
  [0, 1],
  [1, 0],
  [-1, 0],
  [1, -1],
  [-1, -1],
  [1, 1],
  [-1, 1],
];

// Greedy label placement: each label, in the given order, takes the nearest spot around its
// anchor that overlaps no label already placed and no obstacle. Boxes are centred on x, y.
// Returns each label's centre; a label with nowhere free stays on its anchor.
// ponytail: greedy, order decides who moves; simulated annealing if crowds still tangle.
export function placeLabels(
  labels: Box[],
  obstacles: Box[] = [],
  rings = 10,
): { x: number; y: number }[] {
  const placed: Box[] = [...obstacles];
  return labels.map((l) => {
    const step = l.h * 0.9;
    const spots = [[0, 0]];
    for (let r = 1; r <= rings; r++)
      for (const [dx, dy] of DIRS) spots.push([(dx * r * l.w) / 2, dy * r * step]);
    const free =
      spots
        .map(([dx, dy]) => ({ ...l, x: l.x + dx, y: l.y + dy }))
        .find((b) => !placed.some((p) => hits(b, p))) ?? l;
    placed.push(free);
    return { x: free.x, y: free.y };
  });
}

// The point on box b nearest to (x, y): where a leader line from the anchor should end.
export const nearestOn = (b: Box, x: number, y: number) => ({
  x: Math.min(b.x + b.w / 2, Math.max(b.x - b.w / 2, x)),
  y: Math.min(b.y + b.h / 2, Math.max(b.y - b.h / 2, y)),
});
