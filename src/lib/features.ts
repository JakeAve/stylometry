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

// First/second-person hits and word count. Skips the country "US", not the pronoun "us".
function involvement(text: string): { hits: number; words: number } {
  const words = rawTokens(text).filter(isWord);
  const hits = words.filter((w) => w !== "US" && FIRST_SECOND_PERSON.has(base(w))).length;
  return { hits, words: words.length };
}

// Moving-average type-token ratio parts, one running count map so it is O(n).
function mattr(words: string[]): { sum: number; windows: number } {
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
  return { sum, windows: Math.max(0, words.length - WINDOW + 1) };
}

// Summable totals: an author's counts are the sum of their texts' counts.
export type Counts = {
  words: number;
  sentences: number;
  letters: number;
  functionWords: number;
  thirdPerson: number;
  contractions: number;
  nominalization: number;
  pastTense: number;
  archaism: number;
  paratacticAnd: number;
  commas: number;
  involvementHits: number;
  involvementWords: number;
  involvementUnquotedHits: number;
  involvementUnquotedWords: number;
  logLengthSum: number;
  logLengthSqSum: number;
  mattrSum: number;
  mattrWindows: number;
};

export function count(raw: string): Counts {
  const cleaned = clean(raw);
  const sents = sentences(cleaned.text);
  const words = rawTokens(cleaned.text).filter(isWord);
  const logs = sents
    .map((s) => rawTokens(s).filter(isWord).length)
    .filter((l) => l > 0)
    .map(Math.log);
  const inv = involvement(cleaned.text);
  const unq = involvement(withoutQuoted(cleaned));
  const m = mattr(words.map((w) => w.toLowerCase()));
  return {
    words: words.length,
    sentences: logs.length,
    letters: words.join("").match(/\p{L}/gu)?.length ?? 0,
    functionWords: words.filter((w) => FUNCTION_WORDS.has(base(w))).length,
    thirdPerson: words.filter((w) => THIRD_PERSON.has(base(w))).length,
    contractions: words.filter(isContraction).length,
    nominalization: HITS.nominalization(words).length,
    pastTense: pastTenseHits(words).length,
    archaism: archaismHits(words).length,
    paratacticAnd: sents.filter((s) => /^["']?and\b/i.test(s)).length,
    commas: cleaned.text.match(/(?<!\d),|,(?!\d)/g)?.length ?? 0,
    involvementHits: inv.hits,
    involvementWords: inv.words,
    involvementUnquotedHits: unq.hits,
    involvementUnquotedWords: unq.words,
    logLengthSum: logs.reduce((a, b) => a + b, 0),
    logLengthSqSum: logs.reduce((a, b) => a + b * b, 0),
    mattrSum: m.sum,
    mattrWindows: m.windows,
  };
}

export function pool(cs: Counts[]): Counts {
  const total = Object.fromEntries(Object.keys(count("")).map((k) => [k, 0])) as Counts;
  for (const c of cs) for (const k in total) total[k as keyof Counts] += c[k as keyof Counts];
  return total;
}

export function values(c: Counts): Measured {
  const n = c.words;
  const ns = c.sentences;
  const values = Object.fromEntries(FEATURE_IDS.map((id) => [id, null])) as Features;
  if (n === 0) return { words: 0, sentences: ns, values };

  const per1000 = (hits: number) => (hits / n) * 1000;
  const rate = (hits: number, words: number) => (words ? (hits / words) * 1000 : null);

  if (ns >= 5) values.sentenceLength = Math.log(n / ns);
  values.wordLength = c.letters / n;
  // Pooled short texts can pass n >= WINDOW with no whole window.
  if (n >= WINDOW && c.mattrWindows) values.richness = c.mattrSum / c.mattrWindows;
  values.functionWords = per1000(c.functionWords);
  values.involvement = rate(c.involvementHits, c.involvementWords);
  values.involvementUnquoted = rate(c.involvementUnquotedHits, c.involvementUnquotedWords);
  values.thirdPerson = per1000(c.thirdPerson);
  values.contractions = per1000(c.contractions);
  values.nominalization = per1000(c.nominalization);
  values.pastTense = per1000(c.pastTense);
  values.archaism = per1000(c.archaism);
  values.paratacticAnd = per1000(c.paratacticAnd);
  values.commas = per1000(c.commas);
  if (ns >= 40) {
    // Sample variance from the sums; clamped since rounding can dip just below 0.
    const variance = (c.logLengthSqSum - c.logLengthSum ** 2 / ns) / (ns - 1);
    values.rhythm = Math.sqrt(Math.max(0, variance));
  }
  return { words: n, sentences: ns, values };
}

export function measure(raw: string): Measured {
  return values(count(raw));
}
