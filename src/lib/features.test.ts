import { describe, expect, it } from "vite-plus/test";
import { FEATURE_IDS, measure } from "./features";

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
});
