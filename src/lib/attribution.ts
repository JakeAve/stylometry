import { cosineDelta } from "./reference";
import { clean, isWord, rawTokens } from "./text";

// Word counts over a fixed vocabulary, plus the text's total word count.
export type Counts = { words: number; counts: number[] };
export type KnownText = Counts & { label: string; author: string };
export type Candidates = { vocab: string[]; texts: KnownText[] };
// A text with no author, counted on the vocabulary, with its distance to each author.
export type Tested = {
  id: number;
  label: string;
  text: string;
  c: Counts;
  d: (number | null)[];
  best: string;
};
export type Model = { authors: string[]; mean: number[]; sd: number[]; centroids: number[][] };

const VOCAB = 100;

export const tokens = (text: string) =>
  rawTokens(clean(text).text)
    .filter(isWord)
    .map((t) => t.toLowerCase());

export function countVocab(toks: string[], vocab: string[]): Counts {
  const index = new Map(vocab.map((w, i) => [w, i]));
  const counts = vocab.map(() => 0);
  for (const t of toks) {
    const i = index.get(t);
    if (i !== undefined) counts[i]++;
  }
  return { words: toks.length, counts };
}

export const wordCounts = (text: string, vocab: string[]) => countVocab(tokens(text), vocab);

// One pasted block holds several texts, each starting after a line "--- optional label".
export function splitTexts(raw: string): { label: string; text: string }[] {
  const parts = raw.split(/^---[ \t]*(.*)$/m);
  const out = [{ label: "", text: parts[0] }];
  for (let i = 1; i < parts.length; i += 2)
    out.push({ label: parts[i].trim(), text: parts[i + 1] });
  return out
    .filter((p) => p.text.trim())
    .map((p, i) => ({ label: p.label || `Text ${i + 1}`, text: p.text }));
}

// Known texts as counts over their own most frequent words, function and topic words alike.
export function candidatesFrom(
  known: { author: string; texts: { label: string; toks: string[] }[] }[],
  size = VOCAB,
): Candidates {
  const pool = new Map<string, number>();
  for (const a of known)
    for (const t of a.texts) for (const w of t.toks) pool.set(w, (pool.get(w) ?? 0) + 1);
  const vocab = [...pool]
    .sort((a, b) => b[1] - a[1])
    .slice(0, size)
    .map(([w]) => w);
  const texts = known.flatMap((a) =>
    a.texts.map((t) => ({ label: t.label, author: a.author, ...countVocab(t.toks, vocab) })),
  );
  return { vocab, texts };
}

// Per 1,000 words.
export const rates = (c: Counts) => c.counts.map((n) => (n / c.words) * 1000);

const average = (rows: number[][]) =>
  rows[0].map((_, j) => rows.reduce((s, r) => s + r[j], 0) / rows.length);

// Burrows-style: z-score each word's rate across the known texts, then average each author's z-vectors.
// The centre is the mean of the author means, so an author with more texts doesn't pull the
// line between authors into their own cluster.
export function fit(texts: KnownText[]): Model {
  const rs = texts.map(rates);
  const authors = [...new Set(texts.map((p) => p.author))];
  const mean = average(authors.map((a) => average(rs.filter((_, i) => texts[i].author === a))));
  const all = average(rs);
  const sd = all.map((m, j) =>
    Math.sqrt(rs.reduce((s, r) => s + (r[j] - m) ** 2, 0) / (rs.length - 1)),
  );
  const model = { authors, mean, sd, centroids: [] as number[][] };
  model.centroids = authors.map((a) =>
    average(texts.filter((p) => p.author === a).map((p) => zs(model, p))),
  );
  return model;
}

// A word that never varies in the known texts carries no signal, so it scores 0.
export const zs = (m: Pick<Model, "mean" | "sd">, c: Counts) =>
  rates(c).map((r, j) => (m.sd[j] ? (r - m.mean[j]) / m.sd[j] : 0));

// Cosine Delta from the text to each author's centroid, in `authors` order.
export const distances = (m: Model, c: Counts) =>
  m.centroids.map((centroid) => cosineDelta(zs(m, c), centroid));

export function nearest(m: Model, c: Counts): string {
  const d = distances(m, c);
  return m.authors[d.indexOf(Math.min(...d.map((x) => x ?? Infinity)))];
}

// Eder's rolling classification: slide a `window`-word window along the text by `step` words and
// give each window to its nearest author. Empty when the text is shorter than one window.
// ponytail: up to `step - 1` trailing words fall outside the last window.
export function rolling(m: Model, toks: string[], vocab: string[], window = 1000, step = 250) {
  const out = [];
  for (let start = 0; start + window <= toks.length; start += step) {
    const c = countVocab(toks.slice(start, start + window), vocab);
    out.push({ start, end: start + window, nearest: nearest(m, c), distances: distances(m, c) });
  }
  return out;
}

// Where the text sits between authors a and b (indices into `authors`): +1 points straight at a, −1 at b.
export function position(m: Model, c: Counts, a = 0, b = 1): number {
  const axis = m.centroids[a].map((x, j) => x - m.centroids[b][j]);
  return 1 - (cosineDelta(zs(m, c), axis) ?? 1);
}

// Refit without each known text in turn and check it is given back to its author;
// `misses` are the ones that are not, with the author they went to. `byAuthor` scores each author
// on its own, so a big author can't hide a small one that always fails.
export function leaveOneOut(texts: KnownText[]): {
  correct: number;
  total: number;
  misses: { index: number; to: string }[];
  byAuthor: { author: string; correct: number; total: number }[];
} {
  const misses = texts
    .map((p, index) => ({ index, to: nearest(fit(texts.filter((o) => o !== p)), p) }))
    .filter((m) => m.to !== texts[m.index].author);
  const byAuthor = [...new Set(texts.map((p) => p.author))].map((author) => {
    const total = texts.filter((p) => p.author === author).length;
    const missed = misses.filter((m) => texts[m.index].author === author).length;
    return { author, correct: total - missed, total };
  });
  return { correct: texts.length - misses.length, total: texts.length, misses, byAuthor };
}

// Mean of the per-author hit rates; guessing scores 1 / number of authors.
export const balancedAccuracy = (byAuthor: { correct: number; total: number }[]) =>
  byAuthor.reduce((s, a) => s + a.correct / a.total, 0) / byAuthor.length;

// The track record at each vocabulary size, rebuilt from the same tokens; sizes past the
// pooled vocabulary are dropped.
export function mfwCurve(
  known: Parameters<typeof candidatesFrom>[0],
  sizes = [25, 50, 100, 200, 300, 500, 1000],
) {
  const pooled = new Set(known.flatMap((a) => a.texts.flatMap((t) => t.toks))).size;
  return sizes
    .filter((size) => size <= pooled)
    .map((size) => {
      const loo = leaveOneOut(candidatesFrom(known, size).texts);
      return {
        size,
        correct: loo.correct,
        total: loo.total,
        balanced: balancedAccuracy(loo.byAuthor),
      };
    });
}

// Vocabulary indices whose author centroids sit furthest apart, in z units.
export function markers(m: Model, n: number): number[] {
  const spread = m.mean.map((_, j) => {
    const v = m.centroids.map((c) => c[j]);
    return Math.max(...v) - Math.min(...v);
  });
  return spread
    .map((s, j) => [s, j])
    .sort((a, b) => b[0] - a[0])
    .slice(0, n)
    .map(([, j]) => j);
}
