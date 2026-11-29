const LIMIT = 3;

// Polygon vertices around (0, 0): z clipped to ±3 maps to 0..radius, null plots at z = 0. First axis up, then clockwise.
export function radarPoints(zs: (number | null)[], radius: number): { x: number; y: number }[] {
  return zs.map((z, i) => {
    const r = ((Math.max(-LIMIT, Math.min(LIMIT, z ?? 0)) + LIMIT) / (2 * LIMIT)) * radius;
    const angle = -Math.PI / 2 + (2 * Math.PI * i) / zs.length;
    return { x: r * Math.cos(angle), y: r * Math.sin(angle) };
  });
}
