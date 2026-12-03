import { chunkText } from "./attribution";
import type { Collected } from "./files";
import { clean, isWord, rawTokens } from "./text";

// Where the file's author came from: "markers" when a `--- Name` line named a project author.
export type Found = "markers" | "header" | "folder" | "filename" | "none";
export type Piece = {
  name: string;
  work: string;
  author: string;
  suggest?: string;
  voice?: string;
  text: string;
  words: number;
  duplicate?: boolean;
};
export type Incoming = {
  file: string;
  work: string;
  author: string;
  found: Found;
  suggest?: string;
  voices: string[];
  pieces: Piece[];
  whole: string;
  words: number;
  skipped?: string;
};
export type Context = {
  authors: string[];
  aliases: Record<string, string>;
  existing: Set<string>;
  split: boolean;
};

const MARKER = /^---[ \t]+(\S.*?)[ \t]*$/m;

// Counted as the table counts them.
const countWords = (text: string) => rawTokens(clean(text).text).filter(isWord).length;

export function stripHeader(raw: string): {
  text: string;
  title?: string;
  author?: string;
  name?: string;
} {
  let text = raw.replace(/\r\n?/g, "\n");
  let title: string | undefined;
  let author: string | undefined;
  let name: string | undefined;
  const field = (src: string, key: string) =>
    src
      .match(new RegExp(`^${key}:[ \\t]*(.+)$`, "im"))?.[1]
      .trim()
      .replace(/^(["'])(.*)\1$/, "$2");

  const start = text.match(/^\*{3}\s*START OF (?:THE|THIS) PROJECT GUTENBERG.*$/im);
  // After a `--- Name` line, a header belongs to one piece of a joined file, not to the file.
  if (start && !MARKER.test(text.slice(0, start.index))) {
    const head = text.slice(0, start.index);
    title = field(head, "Title");
    author = field(head, "Author");
    text = text.slice(start.index! + start[0].length);
    const end = text.search(
      /^(?:\*{3}\s*END OF (?:THE|THIS) PROJECT GUTENBERG|End of (?:the )?Project Gutenberg)/im,
    );
    if (end >= 0) text = text.slice(0, end);
    text = text.replace(/^\s*Produced by[\s\S]*?\n\s*\n/, "");
  }

  const front = text.match(/^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
  // Only a block of `key: value` lines is front matter; two Markdown rules can enclose prose.
  if (front && front[1].split("\n").every((l) => !l.trim() || /^(\s|[\w-]+:)/.test(l))) {
    title ??= field(front[1], "title");
    author ??= field(front[1], "author");
    name = field(front[1], "name");
    text = text.slice(front[0].length);
  }

  // A title page's "by X" (or "BY" over "X") with every word of X capitalised, so "By the time..."
  // isn't one. An all-caps name is title-cased.
  const head = text.split("\n", 40).join("\n");
  const by = author
    ? null
    : head.match(
        /^[ \t]*[Bb][Yy](?:[ \t]+|[ \t]*\n\s*)(\p{Lu}\S*(?:[ \t]+\p{Lu}\S*){0,4})[ \t]*$/mu,
      );
  if (by) {
    author = by[1].replace(/\.$/, "");
    if (author === author.toUpperCase())
      author = author.toLowerCase().replace(/(^|[\s.])\p{L}/gu, (c) => c.toUpperCase());
    text = text.slice(0, by.index) + text.slice(by.index! + by[0].length);
  }
  return { text: text.trim(), title, author, name };
}

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

// Exact (case-insensitive, or a remembered alias) sets the author; a shared surname or a close
// spelling is only a suggestion ("Alma the Younger" → "Alma", "Baum" → "L. Frank Baum").
export function matchAuthor(
  name: string,
  ctx: Pick<Context, "authors" | "aliases">,
): { author?: string; suggest?: string } {
  const n = name.trim().toLowerCase();
  if (!n) return {};
  const alias = Object.entries(ctx.aliases).find(([k]) => k.toLowerCase() === n);
  if (alias) return { author: alias[1] };
  const exact = ctx.authors.find((a) => a.toLowerCase() === n);
  if (exact) return { author: exact };
  const words = (s: string) => s.toLowerCase().split(/\s+/);
  const nw = words(n);
  const suggest = ctx.authors.find((a) => {
    const aw = words(a);
    return aw.includes(nw.at(-1)!) || nw.includes(aw.at(-1)!) || distance(n, a.toLowerCase()) <= 2;
  });
  return suggest ? { suggest } : {};
}

// FNV-1a over the whitespace-normalised text.
export function fingerprint(text: string): string {
  const s = text.trim().replace(/\s+/g, " ");
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16);
}

export function readText(path: string, raw: string, ctx: Context): Incoming {
  const parts = path.split("/").filter(Boolean);
  const base = (parts.at(-1) ?? path).replace(/\.[^.]+$/, "");
  const folder = parts.at(-2);
  const { text, title, author: headed, name } = stripHeader(raw);
  const work = title || base;

  let author = "";
  let found: Found = "none";
  let suggest: string | undefined;
  // Folder and file names count only on an exact project author, never a remembered voice.
  const names = { ...ctx, aliases: {} };
  const byFolder = folder ? matchAuthor(folder, names) : {};
  const byName = matchAuthor(base, names);
  if (headed) [author, found] = [matchAuthor(headed, ctx).author ?? headed, "header"];
  else if (byFolder.author) [author, found] = [byFolder.author, "folder"];
  else if (byName.author) [author, found] = [byName.author, "filename"];
  else if (folder) suggest = byFolder.suggest ?? folder;

  const piece = (name: string, body: string, extra: Partial<Piece> = {}): Piece => ({
    name,
    work,
    author,
    text: body.trim(),
    words: countWords(body),
    ...extra,
  });

  let pieces: Piece[];
  const split = text.split(MARKER);
  if (split.length > 1) {
    // Text before the first marker is kept as a piece of its own, named after the work.
    pieces = split[0].trim() ? [piece(work, split[0])] : [];
    for (let i = 1; i < split.length; i += 2) {
      const name = split[i];
      const voice = name.replace(/\s+\d+$/, "");
      const m = matchAuthor(voice, ctx);
      pieces.push(
        piece(
          name,
          split[i + 1],
          m.author ? { author: m.author, voice } : { work: voice, voice, suggest: m.suggest },
        ),
      );
      if (m.author) found = "markers";
    }
  } else {
    const words = countWords(text);
    pieces =
      ctx.split && words >= 4000
        ? chunkText(text, Math.round(words / 2000)).map((t, k) =>
            piece(`${name || work} ${String(k + 1).padStart(2, "0")}`, t),
          )
        : [piece(name || work, text)];
  }
  pieces = pieces.filter((p) => p.text);
  for (const p of pieces) if (ctx.existing.has(fingerprint(p.text))) p.duplicate = true;

  const voices = [...new Set(pieces.flatMap((p) => (p.voice ? [p.voice] : [])))];
  const words = pieces.reduce((n, p) => n + p.words, 0);
  return {
    file: path,
    work,
    author,
    found,
    suggest,
    voices,
    pieces,
    whole: text,
    words,
    ...(words ? {} : { skipped: "No text in this file" }),
  };
}

const fileName = (path: string) => path.split("/").at(-1) ?? path;

// Every collected file read; files that couldn't be opened come back skipped with the reason.
export const readAll = (collected: Collected[], ctx: Context): Incoming[] =>
  collected.map((c) =>
    c.text === undefined
      ? {
          file: c.path,
          work: fileName(c.path).replace(/\.[^.]+$/, ""),
          author: "",
          found: "none",
          voices: [],
          pieces: [],
          whole: "",
          words: 0,
          skipped: c.skipped ?? "Couldn't open this",
        }
      : readText(c.path, c.text, ctx),
  );

// Where a `--- Name` voice goes: to an author, as a work by the file's author, or nowhere.
export type VoiceTo = { author: string } | "work" | "out";
// A file on its way in, with what the review chose for it.
export type Adding = Incoming & { on?: boolean; out?: boolean; map?: Record<string, VoiceTo> };
export type ReviewRow = { author?: string; on?: boolean; out?: boolean };

// Read files with the review's choices: each file's row, and where each voice goes. A file with
// one voice shows no voice table, so its row's author is that voice's author too.
export const applyReview = (
  items: Incoming[],
  rows: Record<string, ReviewRow>,
  voices: Record<string, VoiceTo>,
  on: boolean,
): Adding[] =>
  items.map((it) => {
    const row = rows[it.file] ?? {};
    const solo = it.voices.length === 1 ? voices[it.voices[0]] : undefined;
    const author = row.author ?? (typeof solo === "object" ? solo.author : it.author);
    return {
      ...it,
      author,
      on: row.on ?? on,
      out: row.out,
      map: solo ? { [it.voices[0]]: typeof solo === "object" ? { author } : solo } : voices,
    };
  });

export type Plan = {
  pieces: { name: string; work: string; author: string; text: string; on: boolean }[];
  dupes: number;
  unreadable: string[];
  split: boolean;
};

// The texts adding these files makes. `author` (even "") overrides every piece's; a text already
// in `existing` or earlier in the batch is counted as a duplicate instead.
export function planAdd(
  items: Adding[],
  existing: Set<string>,
  opts: { author?: string; on?: boolean } = {},
): Plan {
  const seen = new Set(existing);
  const plan: Plan = { pieces: [], dupes: 0, unreadable: [], split: false };
  for (const it of items) {
    if (it.skipped) plan.unreadable.push(fileName(it.file));
    if (it.skipped || it.out) continue;
    const chunked = !it.voices.length && it.pieces.length > 1;
    for (const p of it.pieces) {
      const to = p.voice ? it.map?.[p.voice] : undefined;
      if (to === "out") continue;
      const fp = fingerprint(p.text);
      if (seen.has(fp)) {
        plan.dupes++;
        continue;
      }
      seen.add(fp);
      plan.split ||= chunked;
      const mapped = typeof to === "object";
      plan.pieces.push({
        name: p.name,
        work: mapped ? it.work : to === "work" ? p.voice! : p.work,
        author: opts.author ?? (mapped ? to.author : p.voice && !to ? p.author : it.author),
        text: p.text,
        on: it.on ?? opts.on ?? true,
      });
    }
  }
  return plan;
}

const plural = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? "" : "s"}`;
const list = (a: string[]) =>
  a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`;

// The toast after an add: "Added 3 works to Thompson, split into 89 texts of about 2,000 words."
export function addMessage({ pieces, dupes, unreadable, split }: Plan, to?: string): string {
  const n = pieces.length;
  const works = new Set(pieces.map((p) => `${p.author}\n${p.work}`)).size;
  const at = to === undefined ? "" : ` to ${to || "No author"}`;
  const out = [
    !n
      ? "Nothing added."
      : n === works
        ? `Added ${plural(n, "text")}${at}.`
        : `Added ${plural(works, "work")}${at}, ${split ? `split into ${plural(n, "text")} of about 2,000 words` : plural(n, "text")}.`,
  ];
  if (dupes) out.push(`${dupes.toLocaleString()} skipped, already in this project.`);
  if (unreadable.length)
    out.push(
      `${unreadable.length > 3 ? `${unreadable.length} files` : list(unreadable)} can't be read.`,
    );
  return out.join(" ");
}
