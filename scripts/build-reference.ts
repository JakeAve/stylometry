import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import {
  AXES,
  FEATURE_IDS,
  RESERVE,
  matchedTokens,
  measure,
  type FeatureId,
  type Features,
} from "../src/lib/features.ts";
import { WORD_COUNT } from "../src/lib/reference.ts";
import type { Reference, SourceType } from "../src/lib/reference.ts";
import { tokens } from "../src/lib/attribution.ts";
import { clean, isWord, tokenize } from "../src/lib/text.ts";
import { chunkParagraphs, gutenbergBody, readManifests, readText } from "./corpus.ts";

const { values: opts } = parseArgs({
  options: {
    "dry-run": { type: "boolean" },
    candidates: { type: "boolean" },
    matches: { type: "string" },
    version: { type: "string", default: "2" },
  },
});
const MATCHABLE = ["nominalization", "archaism", "pastTense"] as const;
type Matchable = (typeof MATCHABLE)[number];
if (opts.matches && !MATCHABLE.includes(opts.matches as Matchable)) {
  throw new Error(`--matches takes one of: ${MATCHABLE.join(", ")}`);
}

type Chunk = { type: SourceType; text: string; raw: string; words: number; values: Features };
const chunks: Chunk[] = [];
for (const m of readManifests()) {
  for (const t of m.texts) {
    const body = gutenbergBody(readText(m.type, t));
    for (const raw of chunkParagraphs(body, t.chunks, t.anchors)) {
      const { words, values } = measure(raw);
      chunks.push({ type: m.type, text: t.id, raw, words, values });
    }
  }
}
const types = [...new Set(chunks.map((c) => c.type))];
const ofType = (type: SourceType) => chunks.filter((c) => c.type === type);

console.log("type        chunks    words");
for (const type of types) {
  const cs = ofType(type);
  const words = cs.reduce((a, c) => a + c.words, 0);
  console.log(`${type.padEnd(10)} ${String(cs.length).padStart(7)} ${String(words).padStart(8)}`);
}

function countTop(lists: string[][], n: number): [string, number][] {
  const counts = new Map<string, number>();
  for (const l of lists) for (const t of l) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n);
}

if (opts.candidates) {
  for (const type of types) {
    const cs = ofType(type);
    const freq = new Map<string, number>();
    for (const c of cs) {
      const words = tokenize(clean(c.raw).text).filter(isWord);
      for (const [w, k] of countTop([words], Infinity)) {
        freq.set(w, (freq.get(w) ?? 0) + k / words.length / cs.length);
      }
    }
    console.log(`\n${type}: top 300 words by mean relative frequency`);
    const top = [...freq].sort((a, b) => b[1] - a[1]).slice(0, 300);
    console.log(top.map(([w, f]) => `${w} ${f.toPrecision(3)}`).join("\n"));
  }
}

if (opts.matches) {
  const id = opts.matches as Matchable;
  for (const type of types) {
    console.log(`\n${type}: top 50 ${id} matches`);
    const top = countTop(
      ofType(type).map((c) => matchedTokens(c.raw, id)),
      50,
    );
    console.log(top.map(([t, k]) => `${String(k).padStart(6)} ${t}`).join("\n"));
  }
}

if (opts["dry-run"] || opts.candidates || opts.matches) process.exit(0);

const present = (cs: Chunk[], id: FeatureId) =>
  cs.map((c) => c.values[id]).filter((v): v is number => v !== null);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const std = (xs: number[]) => {
  const mu = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - mu) ** 2, 0) / (xs.length - 1));
};
function pearson(a: FeatureId, b: FeatureId): number {
  const pairs = chunks.filter((c) => c.values[a] !== null && c.values[b] !== null);
  const xs = pairs.map((c) => c.values[a]!);
  const ys = pairs.map((c) => c.values[b]!);
  const mx = mean(xs);
  const my = mean(ys);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  xs.forEach((x, i) => {
    sxy += (x - mx) * (ys[i] - my);
    sxx += (x - mx) ** 2;
    syy += (ys[i] - my) ** 2;
  });
  return sxx * syy === 0 ? NaN : sxy / Math.sqrt(sxx * syy);
}

const ids = [...AXES, ...RESERVE];
const high: string[] = [];
console.log(`\nPearson r (${ids.map((id, i) => `${i}=${id}`).join(", ")})`);
console.log("    " + ids.map((_, i) => String(i).padStart(7)).join(""));
ids.forEach((a, i) => {
  const row = ids.map((b, j) => {
    const r = pearson(a, b);
    if (j > i && Math.abs(r) > 0.7) high.push(`${a} ~ ${b}: ${r.toFixed(2)}`);
    if (Number.isNaN(r)) return "n/a".padStart(7);
    return (r.toFixed(2) + (i !== j && Math.abs(r) > 0.7 ? "*" : " ")).padStart(7);
  });
  console.log(String(i).padStart(3) + " " + row.join(""));
});
console.log(high.length ? `|r| > 0.7:\n  ${high.join("\n  ")}` : "no pair has |r| > 0.7");

console.log("\nfeature per type: mean, std, share of chunks at 0 / null");
for (const id of FEATURE_IDS) {
  const cells = types.map((type) => {
    const xs = present(ofType(type), id);
    const zero = xs.filter((x) => x === 0).length / xs.length;
    const nul = 1 - xs.length / ofType(type).length;
    return `${type} ${mean(xs).toPrecision(4)} ${std(xs).toPrecision(3)} ${(zero * 100).toFixed(0)}% zero ${(nul * 100).toFixed(0)}% null`;
  });
  console.log(`${id.padEnd(20)} ${cells.join("   ")}`);
}

const round = (x: number) => Number(x.toPrecision(6));

// Each common word's rate per 1,000 words over every chunk; the vocabulary is the words with the
// most occurrences in all, most frequent first, so any prefix is a smaller vocabulary.
const chunkTokens = chunks.map((c) => tokens(c.raw));
const pooled = new Map<string, number>();
for (const toks of chunkTokens) for (const t of toks) pooled.set(t, (pooled.get(t) ?? 0) + 1);
const vocab = [...pooled]
  .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  .slice(0, WORD_COUNT)
  .map(([w]) => w);
const perChunk = chunkTokens.map((toks) => {
  const counts = new Map<string, number>();
  for (const t of toks) counts.set(t, (counts.get(t) ?? 0) + 1);
  return { counts, words: toks.length };
});
const wordRates = vocab.map((w) => perChunk.map((c) => ((c.counts.get(w) ?? 0) / c.words) * 1000));
const reference: Reference = {
  version: opts.version!,
  words: {
    vocab,
    mean: wordRates.map((xs) => round(mean(xs))),
    sd: wordRates.map((xs) => round(std(xs))),
  },
  features: Object.fromEntries(
    FEATURE_IDS.map((id) => {
      const xs = present(chunks, id);
      return [id, { mean: round(mean(xs)), std: round(std(xs)) }];
    }),
  ) as Reference["features"],
  chunks: chunks.map((c) => ({
    type: c.type,
    text: c.text,
    values: Object.fromEntries(
      FEATURE_IDS.map((id) => [id, c.values[id] === null ? null : round(c.values[id]!)]),
    ) as Features,
  })),
};
writeFileSync(
  new URL("../src/lib/reference.json", import.meta.url),
  JSON.stringify(reference, null, 2) + "\n",
);
console.log(
  `\nwrote src/lib/reference.json (version ${reference.version}, ${chunks.length} chunks)`,
);
