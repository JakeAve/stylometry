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
  try {
    return readFileSync(new URL(file, ROOT), "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") {
      throw new Error(`${file} is missing; run \`npm run corpus:fetch-web\` to rebuild it`);
    }
    throw e;
  }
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

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  hellip: "…",
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== "#") return ENTITIES[e.toLowerCase()] ?? m;
    const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return String.fromCodePoint(code);
  });
}

/** Inner HTML of the first `<tag>`, balancing nested ones of the same name. */
export function element(html: string, tag: string): string | undefined {
  const re = new RegExp(`<(/?)${tag}(?:\\s[^>]*)?>`, "gi");
  let depth = 0;
  let start = -1;
  for (const m of html.matchAll(re)) {
    if (!m[1]) {
      if (depth++ === 0) start = m.index + m[0].length;
    } else if (depth > 0 && --depth === 0) return html.slice(start, m.index);
  }
  return start < 0 ? undefined : html.slice(start);
}

export function htmlText(html: string): string {
  const cleaned = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|figure|aside)\b[\s\S]*?<\/\1\s*>/gi, "")
    // Some CMSs put a whole story in one <p>, paragraphs split by a blank line of <br>s.
    .replace(/<br\s*\/?>\s*(?:&nbsp;\s*)?<br\s*\/?>/gi, "</p><p>");
  const root =
    element(cleaned, "article") ?? element(cleaned, "main") ?? element(cleaned, "body") ?? cleaned;
  const paras: string[] = [];
  // Old pages leave <p> unclosed, so a paragraph also ends at the next <p> or block close.
  const p =
    /<p(?:\s[^>]*)?>([\s\S]*?)(?=<\/p\s*>|<p[\s>]|<\/(?:div|td|li|blockquote|section|body)\s*>|$)/gi;
  for (const [, inner] of root.matchAll(p)) {
    const text = decodeEntities(inner.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, ""))
      .replace(/\s+/g, " ")
      .trim();
    if (text) paras.push(text);
  }
  return paras.join("\n\n");
}
