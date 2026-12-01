import { describe, expect, it } from "vite-plus/test";
import { FEATURE_IDS, type Features } from "./features";
import {
  cosineDelta,
  reference,
  referenceWords,
  SD_FLOOR,
  type Reference,
  sourceTypes,
  typeMeans,
  WORD_COUNT,
  zScore,
} from "./reference";

const features = Object.fromEntries(
  FEATURE_IDS.map((id) => [id, { mean: 10, std: 2 }]),
) as Reference["features"];
features.commas = { mean: 5, std: 0 };

const values = (wordLength: number | null, commas: number): Features =>
  ({ ...Object.fromEntries(FEATURE_IDS.map((id) => [id, 1])), wordLength, commas }) as Features;

const fixture: Reference = {
  version: "test",
  features,
  words: { vocab: ["a", "b"], mean: [10, 4], sd: [0.1, 2] },
  chunks: [
    { type: "books", text: "b1", values: values(4, 5) },
    { type: "historical", text: "h1", values: values(3, 9) },
    { type: "books", text: "b2", values: values(6, 5) },
    { type: "historical", text: "h2", values: values(null, 2) },
  ],
};

describe("reference helpers", () => {
  it("gives known z-scores and null for a null value", () => {
    expect(zScore("wordLength", 14, fixture)).toBe(2);
    expect(zScore("wordLength", 7, fixture)).toBe(-1.5);
    expect(zScore("wordLength", null, fixture)).toBeNull();
  });

  it("gives null for a zero-std feature", () => {
    expect(zScore("commas", 5, fixture)).toBeNull();
  });

  it("lists only the types present, in canonical order", () => {
    expect(sourceTypes(fixture)).toEqual(["historical", "books"]);
  });

  it("averages raw values per type, skipping nulls", () => {
    const means = typeMeans(fixture);
    expect(Object.keys(means)).toEqual(["historical", "books"]);
    expect(means.books.wordLength).toBe(5);
    expect(means.books.commas).toBe(5);
    expect(means.historical.wordLength).toBe(3);
    expect(means.historical.commas).toBe(5.5);
  });

  it("loads the real reference with its present types", () => {
    expect(sourceTypes().length).toBeGreaterThan(0);
  });
});

describe("referenceWords", () => {
  it("takes a prefix and floors the sd at a share of the mean", () => {
    const w = referenceWords(2, fixture);
    expect(w.vocab).toEqual(["a", "b"]);
    expect(w.sd).toEqual([SD_FLOOR * 10, 2]);
    expect(referenceWords(1, fixture).mean).toEqual([10]);
  });

  it("freezes the real reference's common words", () => {
    expect(reference.words.vocab).toHaveLength(WORD_COUNT);
    expect(reference.words.vocab.slice(0, 3)).toEqual(["the", "and", "of"]);
    expect(referenceWords(WORD_COUNT).sd.every((s) => s > 0)).toBe(true);
  });
});

describe("cosineDelta", () => {
  it("is 0 for the same direction, 2 for opposite, and skips nulls", () => {
    expect(cosineDelta([1, 2, null], [2, 4, 9])).toBeCloseTo(0);
    expect(cosineDelta([1, -1], [-1, 1])).toBeCloseTo(2);
    expect(cosineDelta([1, 0], [0, 1])).toBeCloseTo(1);
    expect(cosineDelta([null, 1], [1, null])).toBeNull();
  });
});
