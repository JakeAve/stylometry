import { describe, expect, it } from "vite-plus/test";
import { count, FEATURE_IDS, matchedTokens, measure, pool, values } from "./features";
import mark1 from "./fixtures/kjv-mark-1.txt?raw";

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
    expect(m.values.archaism).toBe(0);
  });

  it("returns all-null values for empty text", () => {
    const { words, values } = measure("");
    expect(words).toBe(0);
    expect(FEATURE_IDS.every((id) => values[id] === null)).toBe(true);
  });

  it("computes rhythm from 40 sentences, not fewer", () => {
    expect(measure("One two. One two three four. ".repeat(19)).values.rhythm).toBeNull();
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
    expect(hits("The man walked home and his wife smiled.", "pastTense")).toBe(2);
    expect(hits("We hope to succeed and exceed targets.", "pastTense")).toBe(0);
    expect(hits("the nation's moment of happiness", "nominalization")).toBe(1);
  });

  it("skips commas between digits", () => {
    const m = measure("The budget rose to 1,250,000 dollars, they said.");
    expect((m.values.commas! * m.words) / 1000).toBeCloseTo(1);
  });

  it("measures archaism and sentence-initial And on KJV Mark 1", () => {
    const m = measure(mark1);
    // Archaism, by grep -oiw: 34 list words (thou 8, thee 4, thy 5, thyself 1, ye 3, unto 11,
    // saith 2), 3 -eth verbs (cometh, driveth, commandeth; Nazareth x2 excluded), 3 art beside thou.
    expect(m.values.archaism).toBeCloseTo((40 * 1000) / m.words);
    // And: 35 verses open with "And"; 1:7, 1:11, 1:15 and 1:44 follow ; : , ; so 31 start sentences.
    expect(m.values.paratacticAnd).toBeCloseTo((31 * 1000) / m.words);
  });

  it("skips false archaisms", () => {
    for (const text of ["the art of war", "ye olde shoppe", "teeth", "twentieth"]) {
      expect(measure(text).values.archaism).toBe(0);
    }
    expect(measure("Thou art here").values.archaism).toBeCloseTo((2 * 1000) / 3);
  });
});

describe("pool", () => {
  it("pooled counts match measure on joined texts", () => {
    const other = Array.from(
      { length: 45 },
      (_, i) => `"I'm sure you're right," she said, ${i}. And we walked home, the nation's hope.`,
    ).join(" ");
    const pooled = values(pool([count(mark1), count(other)]));
    const joined = measure(`${mark1}\n\n${other}`);
    expect(pooled.words).toBe(joined.words);
    expect(pooled.sentences).toBe(joined.sentences);
    for (const id of FEATURE_IDS) {
      const [p, j] = [pooled.values[id], joined.values[id]];
      expect(p === null, id).toBe(j === null);
      expect(Math.abs(p! - j!), id).toBeLessThan(id === "richness" ? 0.01 : 1e-9);
    }
  });

  it("turns no counts into all-null values", () => {
    expect(FEATURE_IDS.every((id) => values(pool([])).values[id] === null)).toBe(true);
  });
});

describe("matchedTokens", () => {
  it("lists the archaism hits measure counts", () => {
    expect(matchedTokens("Thou art he that cometh", "archaism")).toEqual(["thou", "art", "cometh"]);
  });
});
