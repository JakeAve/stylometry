import { ARCHAIC_WORDS, ETH_STOP } from "./lists/archaisms";
import { FUNCTION_WORDS } from "./lists/functionWords";
import { NOMINALIZATION_STOP } from "./lists/nominalizationStop";
import { ED_STOP, IRREGULAR_PRETERITES } from "./lists/preterites";
import { FIRST_SECOND_PERSON, THIRD_PERSON } from "./lists/pronouns";
import { clean, isWord, rawTokens, sentences, withoutQuoted } from "./text";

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
  "involvementUnquoted",
] as const;

export type FeatureId = (typeof FEATURE_IDS)[number];
export type Features = Record<FeatureId, number | null>;
export type Measured = { words: number; sentences: number; values: Features };

export const AXES: readonly FeatureId[] = [
  "sentenceLength",
  "wordLength",
  "richness",
  "commas",
  "involvement",
  "thirdPerson",
  "contractions",
  "rhythm",
];
export const RESERVE: readonly FeatureId[] = ["nominalization", "pastTense", "functionWords"];
export const FLAGS: readonly FeatureId[] = ["archaism", "paratacticAnd"];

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
  involvementUnquoted: "Involvement outside quotes",
};

const WINDOW = 100;

const IRREGULAR: Record<string, string> = {
  "can't": "can",
  "won't": "will",
  "shan't": "shall",
  "ain't": "am",
};

// Drops a contraction suffix: can't -> can, I'm -> i.
function base(token: string): string {
  const t = token.toLowerCase();
  return IRREGULAR[t] ?? t.replace(/n't$|'(?:ll|re|ve|m|d|s)$/, "");
}

const S_HOSTS = new Set(["it", "that", "he", "she", "there", "here", "what", "who", "let"]);

function isContraction(token: string): boolean {
  const t = token.toLowerCase();
  if (/n't$|'(?:ll|re|ve|m|d)$/.test(t)) return true;
  return t.endsWith("'s") && S_HOSTS.has(base(t));
}

const AUX = new Set("have has had having be am is are was were been being".split(" "));
const DETERMINERS = new Set(
  "the a an this that these those my your his her its our their".split(" "),
);

function isNominalization(token: string): boolean {
  const t = token.toLowerCase().replace(/'s$/, "");
  return /(?:tions?|ments?|ness(?:es)?|it(?:y|ies))$/.test(t) && !NOMINALIZATION_STOP.has(t);
}

// Irregular preterites, plus -ed words not within two tokens of have/be or directly after a determiner (participles, adjectives).
function pastTenseHits(words: string[]): string[] {
  const lower = words.map((w) => w.toLowerCase());
  const blocks = lower.map((t) => AUX.has(base(t)) || /'(?:m|re|ve)$/.test(t));
  return lower.filter((t, i) => {
    if (IRREGULAR_PRETERITES.has(t)) return true;
    if (t.length < 4 || !t.endsWith("ed") || ED_STOP.has(t)) return false;
    return !(blocks[i - 1] || blocks[i - 2] || DETERMINERS.has(lower[i - 1]));
  });
}

// List words, -eth verbs, and art/-est only beside thou ("thou art" is 2 hits: thou and art).
function archaismHits(words: string[]): string[] {
  const lower = words.map((w) => w.toLowerCase());
  return lower.filter((t, i) => {
    if (t === "ye") return lower[i + 1] !== "olde" && lower[i + 1] !== "old";
    if (ARCHAIC_WORDS.has(t)) return true;
    if (t === "art" || t.endsWith("est")) return lower[i - 1] === "thou" || lower[i + 1] === "thou";
    return t.endsWith("eth") && !t.endsWith("ieth") && !ETH_STOP.has(t);
  });
}

const HITS = {
  nominalization: (words: string[]) => words.filter(isNominalization).map((w) => w.toLowerCase()),
  pastTense: pastTenseHits,
  archaism: archaismHits,
};

// The lowercased tokens counted as hits for a feature, for inspecting what a counter catches.
export function matchedTokens(raw: string, id: keyof typeof HITS): string[] {
  return HITS[id](rawTokens(clean(raw).text).filter(isWord));
}

// Hits per 1,000 words, or null for no words. Skips the country "US", not the pronoun "us".
function involvementRate(text: string): number | null {
  const words = rawTokens(text).filter(isWord);
  if (!words.length) return null;
  const hits = words.filter((w) => w !== "US" && FIRST_SECOND_PERSON.has(base(w))).length;
  return (hits / words.length) * 1000;
}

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
  const lengths = sents.map((s) => rawTokens(s).filter(isWord).length).filter((l) => l > 0);
  const ns = lengths.length;
  if (n === 0) return { words: 0, sentences: ns, values };

  const per1000 = (count: number) => (count / n) * 1000;

  if (ns >= 5) values.sentenceLength = Math.log(n / ns);
  values.wordLength = words.join("").match(/\p{L}/gu)!.length / n;
  if (n >= WINDOW) values.richness = mattr(words.map((w) => w.toLowerCase()));
  values.functionWords = per1000(words.filter((w) => FUNCTION_WORDS.has(base(w))).length);
  values.involvement = involvementRate(cleaned.text);
  values.involvementUnquoted = involvementRate(withoutQuoted(cleaned));
  values.thirdPerson = per1000(words.filter((w) => THIRD_PERSON.has(base(w))).length);
  values.contractions = per1000(words.filter(isContraction).length);
  values.nominalization = per1000(HITS.nominalization(words).length);
  values.pastTense = per1000(pastTenseHits(words).length);
  values.archaism = per1000(archaismHits(words).length);
  values.paratacticAnd = per1000(sents.filter((s) => /^["']?and\b/i.test(s)).length);
  values.commas = per1000(cleaned.text.match(/(?<!\d),|,(?!\d)/g)?.length ?? 0);
  if (ns >= 40) {
    const logs = lengths.map(Math.log);
    const mean = logs.reduce((a, b) => a + b, 0) / logs.length;
    values.rhythm = Math.sqrt(logs.reduce((a, b) => a + (b - mean) ** 2, 0) / (logs.length - 1));
  }
  return { words: n, sentences: ns, values };
}
