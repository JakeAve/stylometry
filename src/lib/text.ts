import { ABBREVIATIONS } from "./lists/abbreviations";

export type Span = { start: number; end: number };
export type Cleaned = { text: string; quoted: Span[] };

const TOKEN = /[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu;

function isHeading(p: string): boolean {
  return !p.includes("\n") && p.split(/\s+/).length <= 8 && !/[.?!"]$/.test(p);
}

export function clean(raw: string): Cleaned {
  const paras = raw
    .replace(/\r\n?/g, "\n")
    .replace(/(?:https?:\/\/|www\.)\S+/g, "")
    .replace(/\b\d+:\d+\b/g, "")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/--|[–—]/g, "—")
    .replace(/[ \t]+/g, " ")
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const kept = paras.length > 1 ? paras.filter((p) => !isHeading(p)) : paras;
  return { text: kept.join("\n\n"), quoted: [] };
}

export function rawTokens(text: string): string[] {
  return text.match(TOKEN) ?? [];
}

export function tokenize(text: string): string[] {
  return rawTokens(text).map((t) => t.toLowerCase());
}

export function isWord(token: string): boolean {
  return /\p{L}/u.test(token);
}

const BOUNDARY = /([.!?]+)["')\]]?\s+(?=["'(\p{Lu}\p{N}])/gu;

export function sentences(text: string): string[] {
  const out: string[] = [];
  for (const para of text.split(/\n{2,}/)) {
    let start = 0;
    for (const m of para.matchAll(BOUNDARY)) {
      if (m[1] === ".") {
        const word = para.slice(start, m.index).match(/(\S+)$/)?.[1] ?? "";
        const bare = word.replace(/^\W+/u, "");
        if (ABBREVIATIONS.has(bare.toLowerCase()) || /^(?!I$)\p{Lu}$/u.test(bare)) continue;
      }
      out.push(para.slice(start, m.index! + m[0].length));
      start = m.index! + m[0].length;
    }
    out.push(para.slice(start));
  }
  return out.map((s) => s.trim()).filter(Boolean);
}
