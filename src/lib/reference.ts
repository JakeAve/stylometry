import type { FeatureId, Features } from "./features";

export type SourceType = "historical" | "books" | "news" | "blogs" | "ai";

export type Reference = {
  version: string;
  features: Record<FeatureId, { mean: number; std: number }>;
  chunks: { type: SourceType; text: string; values: Features }[];
};
