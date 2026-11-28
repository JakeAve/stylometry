import { clean, isWord, rawTokens, sentences } from "./text";

export const FEATURE_IDS = [
  "sentenceLength",
  "wordLength",
  "richness",
  "functionWords",
  "commas",
  "involvement",
  "thirdPerson",
  "contractions",
  "rhythm",
  "nominalization",
  "pastTense",
  "archaism",
  "paratacticAnd",
  "markers",
  "involvementUnquoted",
] as const;

export type FeatureId = (typeof FEATURE_IDS)[number];
export type Features = Record<FeatureId, number | null>;
export type Measured = { words: number; sentences: number; values: Features };

export const AXES: readonly FeatureId[] = [
  "sentenceLength",
  "wordLength",
  "richness",
  "functionWords",
  "commas",
  "involvement",
  "thirdPerson",
  "contractions",
];
export const RESERVE: readonly FeatureId[] = ["rhythm", "nominalization", "pastTense"];
export const FLAGS: readonly FeatureId[] = ["archaism", "paratacticAnd", "markers"];

export const FEATURE_LABELS: Record<FeatureId, string> = {
  sentenceLength: "Sentence length",
  wordLength: "Word length",
  richness: "Vocabulary richness",
  functionWords: "Function-word density",
  commas: "Comma rate",
  involvement: "Involvement",
  thirdPerson: "Third-person reference",
  contractions: "Contraction rate",
  rhythm: "Rhythm",
  nominalization: "Nominalization",
  pastTense: "Past tense",
  archaism: "Archaism",
  paratacticAnd: "Sentence-initial And",
  markers: "2024 LLM-marker vocabulary",
  involvementUnquoted: "Involvement outside quotes",
};

const WINDOW = 100;

// Moving-average type-token ratio, one running count map so it is O(n).
function mattr(words: string[]): number {
  const counts = new Map<string, number>();
  let sum = 0;
  words.forEach((w, i) => {
    counts.set(w, (counts.get(w) ?? 0) + 1);
    if (i >= WINDOW) {
      const old = words[i - WINDOW];
      const c = counts.get(old)! - 1;
      if (c) counts.set(old, c);
      else counts.delete(old);
    }
    if (i >= WINDOW - 1) sum += counts.size / WINDOW;
  });
  return sum / (words.length - WINDOW + 1);
}

export function measure(raw: string): Measured {
  const cleaned = clean(raw);
  const sents = sentences(cleaned.text);
  const words = rawTokens(cleaned.text).filter(isWord);
  const n = words.length;
  const values = Object.fromEntries(FEATURE_IDS.map((id) => [id, null])) as Features;
  if (n === 0) return { words: 0, sentences: sents.length, values };

  const per1000 = (count: number) => (count / n) * 1000;
  const lengths = sents.map((s) => rawTokens(s).filter(isWord).length).filter((l) => l > 0);

  if (sents.length >= 5) values.sentenceLength = Math.log(n / sents.length);
  values.wordLength = words.join("").match(/\p{L}/gu)!.length / n;
  if (n >= WINDOW) values.richness = mattr(words.map((w) => w.toLowerCase()));
  values.commas = per1000(cleaned.text.split(",").length - 1);
  if (sents.length >= 100) {
    const logs = lengths.map(Math.log);
    const mean = logs.reduce((a, b) => a + b, 0) / logs.length;
    values.rhythm = Math.sqrt(logs.reduce((a, b) => a + (b - mean) ** 2, 0) / (logs.length - 1));
  }
  return { words: n, sentences: sents.length, values };
}
