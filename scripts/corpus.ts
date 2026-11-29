import { readdirSync, readFileSync } from "node:fs";
import { isWord, tokenize } from "../src/lib/text.ts";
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

const CHUNK_WORDS = 2000;

export function gutenbergBody(raw: string): string {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const start = lines.findIndex((l) => l.startsWith("*** START OF"));
  const end = lines.findIndex((l, i) => i > start && l.startsWith("*** END OF"));
  if (start < 0 || end < 0) return lines.join("\n");
  return lines.slice(start + 1, end).join("\n");
}

export function chunkParagraphs(body: string, n: number, anchors?: string[]): string[] {
  const paras = body
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const words = paras.map((p) => tokenize(p).filter(isWord).length);
  const take = (from: number): number => {
    let sum = 0;
    for (let i = from; i < paras.length; i++) {
      sum += words[i];
      if (sum >= CHUNK_WORDS) return i + 1;
    }
    throw new Error(`body too short for a ${CHUNK_WORDS}-word chunk starting at paragraph ${from}`);
  };
  const flat = (s: string) => s.replace(/\s+/g, " ");
  const starts: number[] = [];
  if (anchors) {
    if (anchors.length !== n) throw new Error(`${anchors.length} anchors for ${n} chunks`);
    for (const a of anchors) {
      const i = paras.findIndex((p) => flat(p).includes(flat(a)));
      if (i < 0) throw new Error(`anchor not found: ${a}`);
      starts.push(i);
    }
  } else {
    const skip = Math.floor(paras.length * 0.05);
    let prevEnd = skip;
    for (let k = 0; k < n; k++) {
      const s = Math.max(prevEnd, skip + Math.floor((k * (paras.length - skip)) / n));
      starts.push(s);
      prevEnd = take(s);
    }
  }
  return starts.map((s) => paras.slice(s, take(s)).join("\n\n"));
}
