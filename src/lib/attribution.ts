import { cosineDelta, referenceWords, WORD_COUNT } from "./reference";
import { lda, pca } from "./lda";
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
// What each word's rate is measured against: the known texts themselves, or the frozen reference corpus.
export type Baseline = "batch" | "reference";
export type Model = {
  authors: string[];
  mean: number[];
  sd: number[];
  centroids: number[][];
  baseline: Baseline;
};

const VOCAB = 100;
// The radar clips its z-scores at the same distance.
const CLIP = 3;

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

// Cuts a text into `n` pieces of about equal length, each ending at a sentence end where one
// follows its share. ponytail: equal by characters, not words; close enough at ~2,000 words.
export function chunkText(text: string, n: number): string[] {
  const out: string[] = [];
  let from = 0;
  for (let k = 1; k < n; k++) {
    const target = Math.max(from, Math.round((text.length * k) / n));
    const end = /[.!?]["'”’)\]]*\s+/g;
    end.lastIndex = target;
    const m = end.exec(text);
    // A sentence end past the next piece's share would leave that piece empty; cut between words.
    const next = Math.round((text.length * (k + 1)) / n);
    const cut =
      m && m.index < next ? m.index + m[0].length : text.indexOf(" ", target) + 1 || text.length;
    out.push(text.slice(from, cut));
    from = cut;
  }
  out.push(text.slice(from));
  return out.map((t) => t.trim()).filter(Boolean);
}

// The batch is enough when every author has two texts to measure spread from; with fewer, only the
// reference corpus can say what a word's rate normally does.
export const pickBaseline = (texts: { author: string }[]): Baseline => {
  const per = new Map<string, number>();
  for (const t of texts) per.set(t.author, (per.get(t.author) ?? 0) + 1);
  return [...per.values()].every((n) => n >= 2) ? "batch" : "reference";
};

// Known texts as counts over a vocabulary: their own most frequent words, function and topic
// words alike, or for the reference baseline the reference corpus's.
export function candidatesFrom(
  known: { author: string; texts: { label: string; toks: string[] }[] }[],
  size?: number,
  baseline: Baseline = "batch",
): Candidates {
  const pool = new Map<string, number>();
  for (const a of known)
    for (const t of a.texts) for (const w of t.toks) pool.set(w, (pool.get(w) ?? 0) + 1);
  size ??= baseline === "reference" ? WORD_COUNT : VOCAB;
  const vocab =
    baseline === "reference"
      ? referenceWords(size).vocab
      : [...pool]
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
// With the "reference" baseline the mean and sd come from the reference corpus instead, and the
// counts must be over its vocabulary (`candidatesFrom` with the same baseline).
export function fit(texts: KnownText[], baseline: Baseline = "batch"): Model {
  const rs = texts.map(rates);
  const authors = [...new Set(texts.map((p) => p.author))];
  let mean: number[];
  let sd: number[];
  if (baseline === "reference") {
    ({ mean, sd } = referenceWords(texts[0].counts.length));
  } else {
    mean = average(authors.map((a) => average(rs.filter((_, i) => texts[i].author === a))));
    const all = average(rs);
    sd = all.map((m, j) =>
      Math.sqrt(rs.reduce((s, r) => s + (r[j] - m) ** 2, 0) / (rs.length - 1)),
    );
  }
  const model = { authors, mean, sd, centroids: [] as number[][], baseline };
  model.centroids = authors.map((a) =>
    average(texts.filter((p) => p.author === a).map((p) => zs(model, p))),
  );
  return model;
}

// A word that never varies in the known texts carries no signal, so it scores 0. Against the
// reference a rare word can still run far, so those z-scores are clipped.
export const zs = (m: Pick<Model, "mean" | "sd" | "baseline">, c: Counts) =>
  rates(c).map((r, j) => {
    const z = m.sd[j] ? (r - m.mean[j]) / m.sd[j] : 0;
    return m.baseline === "reference" ? Math.max(-CLIP, Math.min(CLIP, z)) : z;
  });

// Cosine Delta from the text to each author's centroid, in `authors` order.
export const distances = (m: Model, c: Counts) =>
  m.centroids.map((centroid) => cosineDelta(zs(m, c), centroid));

// Each row's k nearest other columns of a square distance matrix, closest first; ties keep index order.
export const nearestFew = (d: number[][], k: number) =>
  d.map((row, i) =>
    row
      .map((v, j) => ({ j, v }))
      .filter(({ j }) => j !== i)
      .sort((a, b) => a.v - b.v || a.j - b.j)
      .slice(0, k),
  );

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
// on its own, so a big author can't hide a small one that always fails. An author with one text
// has nothing left to go back to once it is held out, so only authors with two or more are tested.
export function leaveOneOut(
  texts: KnownText[],
  baseline: Baseline = "batch",
): {
  correct: number;
  total: number;
  misses: { index: number; to: string }[];
  byAuthor: { author: string; correct: number; total: number }[];
} {
  const per = new Map<string, number>();
  for (const p of texts) per.set(p.author, (per.get(p.author) ?? 0) + 1);
  const held = texts.flatMap((p, index) => (per.get(p.author)! >= 2 ? [index] : []));
  const misses = held
    .map((index) => ({
      index,
      to: nearest(
        fit(
          texts.filter((_, i) => i !== index),
          baseline,
        ),
        texts[index],
      ),
    }))
    .filter((m) => m.to !== texts[m.index].author);
  const byAuthor = [...per]
    .filter(([, n]) => n >= 2)
    .map(([author, total]) => {
      const missed = misses.filter((m) => texts[m.index].author === author).length;
      return { author, correct: total - missed, total };
    });
  return { correct: held.length - misses.length, total: held.length, misses, byAuthor };
}

// The author map (LDA, fitted on the known texts only) and the cluster map (PCA, fitted on every
// text, authors unseen), on each text's z-scores. The same arguments, so a chart can call either.
export const ldaMap = (m: Model, known: KnownText[], _tested: Counts[]) =>
  lda(
    known.map((t) => zs(m, t)),
    known.map((t) => t.author),
    Math.min(2, m.authors.length - 1),
  );
export const pcaMap = (m: Model, known: KnownText[], tested: Counts[]) =>
  pca([...known, ...tested].map((c) => zs(m, c)));

export type Loo = ReturnType<typeof leaveOneOut>;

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
