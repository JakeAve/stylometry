import { ABBREVIATIONS } from "./lists/abbreviations";

export type Span = { start: number; end: number };
export type Cleaned = { text: string; quoted: Span[] };

const TOKEN = /[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu;

function isHeading(p: string): boolean {
  return !p.includes("\n") && p.split(/\s+/).length <= 8 && !/[.?!"”:,;—]$/.test(p);
}

export function clean(raw: string): Cleaned {
  const paras = raw
    .replace(/\r\n?/g, "\n")
    .replace(/(?:https?:\/\/|www\.)\S*[^\s.,;:!?)"'”]/g, "")
    .replace(/\n\s*\n\d+:\d+\s+/g, " ")
    .replace(/\b\d+:\d+\s*/g, "")
    .replace(/--|[–—]/g, "—")
    .replace(/[ \t]+/g, " ")
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const kept = paras.length > 1 ? paras.filter((p) => !isHeading(p)) : paras;
  // Curly quotes are one code unit like their straight forms, so spans survive the mapping.
  const text = kept.join("\n\n").replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
  return { text, quoted: quotedSpans(kept) };
}

// Spans include the quote marks. A paragraph left open counts only when the next one opens a quote.
function quotedSpans(paras: string[]): Span[] {
  const spans: Span[] = [];
  let at = 0;
  paras.forEach((p, i) => {
    const found: Span[] = [];
    let open = -1;
    let bad = false;
    for (const m of p.matchAll(/[“”"]/g)) {
      if (m[0] === "“" || (m[0] === '"' && open < 0)) {
        if (open >= 0) bad = true;
        open = m.index!;
      } else if (open < 0) bad = true;
      else {
        found.push({ start: open, end: m.index! + 1 });
        open = -1;
      }
    }
    if (open >= 0) {
      if (/^[“"]/.test(paras[i + 1] ?? "")) found.push({ start: open, end: p.length });
      else bad = true;
    }
    const words = (s: Span) => rawTokens(p.slice(s.start, s.end)).length;
    if (!bad && found.every((s) => words(s) <= 300)) {
      for (const s of found) if (words(s) > 3) spans.push({ start: at + s.start, end: at + s.end });
    }
    at += p.length + 2;
  });
  return spans;
}

export function withoutQuoted({ text, quoted }: Cleaned): string {
  let out = "";
  let i = 0;
  for (const s of quoted) {
    out += text.slice(i, s.start);
    i = s.end;
  }
  return out + text.slice(i);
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
