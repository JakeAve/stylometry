import { FEATURE_IDS, type FeatureId, type Features } from "./features";
import data from "./reference.json";

export type SourceType = "historical" | "books" | "news" | "blogs" | "ai";

export type Reference = {
  version: string;
  features: Record<FeatureId, { mean: number; std: number }>;
  chunks: { type: SourceType; text: string; values: Features }[];
};

export const reference = data as Reference;

export function zScore(id: FeatureId, value: number | null, ref = reference): number | null {
  const { mean, std } = ref.features[id];
  return value === null || !std ? null : (value - mean) / std;
}

export const SOURCE_LABELS: Record<SourceType, string> = {
  historical: "Historical",
  books: "Books",
  news: "News",
  blogs: "Blogs",
  ai: "AI",
};

const ORDER = Object.keys(SOURCE_LABELS) as SourceType[];

export function sourceTypes(ref = reference): SourceType[] {
  const present = new Set(ref.chunks.map((c) => c.type));
  return ORDER.filter((t) => present.has(t));
}

// Mean raw value per feature for each type present, skipping nulls; only present types are keys.
export function typeMeans(ref = reference): Record<SourceType, Features> {
  const out = {} as Record<SourceType, Features>;
  for (const t of sourceTypes(ref)) {
    const chunks = ref.chunks.filter((c) => c.type === t);
    out[t] = Object.fromEntries(
      FEATURE_IDS.map((id) => {
        const vals = chunks.map((c) => c.values[id]).filter((v) => v !== null);
        return [id, vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null];
      }),
    ) as Features;
  }
  return out;
}

// Cosine Delta (1 − cosine similarity) between two z-vectors, over the positions both have; 0 is the same direction, 2 opposite.
export function cosineDelta(a: (number | null)[], b: (number | null)[]): number | null {
  let dot = 0;
  let na = 0;
  let nb = 0;
  a.forEach((x, i) => {
    const y = b[i];
    if (x === null || y === null) return;
    dot += x * y;
    na += x * x;
    nb += y * y;
  });
  return na && nb ? 1 - dot / Math.sqrt(na * nb) : null;
}
