import { describe, expect, it } from "vite-plus/test";
import { FEATURE_IDS, measure } from "./features";
import { MARKER_WORDS } from "./lists/markers";

const name = (i: number) => String.fromCharCode(97 + Math.floor(i / 26), 97 + (i % 26));

describe("measure", () => {
  it("scores richness 1 for distinct words and 0.01 for one repeated word", () => {
    const distinct = Array.from({ length: 200 }, (_, i) => name(i)).join(" ");
    expect(measure(distinct).values.richness).toBeCloseTo(1);
    expect(measure("go ".repeat(200)).values.richness).toBeCloseTo(0.01);
  });

  it("matches a hand-counted six-sentence fixture", () => {
    const m = measure("The cat sat. A dog ran, hid. We saw it. He had one. She is up. They go on.");
    expect(m.words).toBe(19);
    expect(m.sentences).toBe(6);
    expect(m.values.sentenceLength).toBeCloseTo(Math.log(19 / 6));
    expect(m.values.wordLength).toBeCloseTo(49 / 19);
    expect(m.values.commas).toBeCloseTo(1000 / 19);
    expect(m.values.richness).toBeNull();
    expect(m.values.rhythm).toBeNull();
    expect(m.values.archaism).toBeNull();
  });

  it("returns all-null values for empty text", () => {
    const { words, values } = measure("");
    expect(words).toBe(0);
    expect(FEATURE_IDS.every((id) => values[id] === null)).toBe(true);
  });

  it("computes rhythm from 100 sentences", () => {
    const text = Array.from({ length: 50 }, () => "One two. One two three four.").join(" ");
    const r = measure(text).values.rhythm!;
    expect(r).toBeGreaterThan(0.34);
    expect(r).toBeLessThan(0.36);
  });

  it("counts involvement and contractions", () => {
    const m = measure("I'm sure you're right, John's dog isn't");
    expect((m.values.involvement! * m.words) / 1000).toBeCloseTo(2);
    expect((m.values.contractions! * m.words) / 1000).toBeCloseTo(3);
  });

  it("skips the country US but not the pronoun", () => {
    expect(measure("the US said").values.involvement).toBe(0);
    expect(measure("it gave us this").values.involvement).toBeGreaterThan(0);
  });

  it("measures involvement lower outside quotes", () => {
    const m = measure('He walked home. "I will go with you now," he said. It rained.').values;
    expect(m.involvement!).toBeGreaterThan(m.involvementUnquoted!);
  });

  it("counts past tense and nominalization", () => {
    const hits = (text: string, id: "pastTense" | "nominalization") => {
      const m = measure(text);
      return Math.round((m.values[id]! * m.words) / 1000);
    };
    expect(hits("He went and walked home", "pastTense")).toBe(2);
    expect(hits("He has walked", "pastTense")).toBe(0);
    expect(hits("the walked path", "pastTense")).toBe(0);
    expect(hits("the nation's moment of happiness", "nominalization")).toBe(1);
  });

  it("measures LLM-marker vocabulary", () => {
    expect(MARKER_WORDS.has("delves")).toBe(true);
    expect(MARKER_WORDS.size).toBeGreaterThan(200);
    expect(measure("This study delves into intricate details").values.markers!).toBeGreaterThan(0);
    expect(measure("The cat sat on the mat").values.markers).toBe(0);
  });
});
