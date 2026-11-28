import { readdirSync, readFileSync } from "node:fs";
import type { SourceType } from "../src/lib/reference.ts";

export type ManifestText = {
  id: string;
  title: string;
  author: string;
  year: number;
  licence: string;
  chunks: number;
  url?: string;
  path?: string;
  anchors?: string[];
  sha256?: string;
  words?: number;
  articles?: { title: string; author: string; url: string; date: string }[];
  model?: string;
  generated?: string;
};

export type Manifest = { type: SourceType; texts: ManifestText[] };

const ROOT = new URL("../", import.meta.url);
const MANIFESTS = new URL("corpus/manifest/", ROOT);

export function readManifests(): Manifest[] {
  return readdirSync(MANIFESTS)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => JSON.parse(readFileSync(new URL(f, MANIFESTS), "utf8")) as Manifest);
}

export function readText(type: SourceType, text: ManifestText): string {
  const file = text.path ?? `corpus/raw/${type}/${text.id}.txt`;
  return readFileSync(new URL(file, ROOT), "utf8");
}
