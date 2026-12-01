import { describe, expect, it } from "vite-plus/test";
import {
  candidatesFrom,
  balancedAccuracy,
  fit,
  leaveOneOut,
  markers,
  mfwCurve,
  nearest,
  position,
  rolling,
  splitTexts,
  tokens,
  wordCounts,
  type KnownText,
} from "./attribution";

const vocab = ["upon", "whilst", "the"];
const sample = (author: string, text: string): KnownText => ({
  label: author,
  author,
  ...wordCounts(text, vocab),
});
// Hamilton says "upon", Madison "whilst"; "the" is shared and should not separate them.
const samples = [
  sample("H", "Upon the hill upon the road and the rest."),
  sample("H", "We rely upon the people upon the whole for the rest."),
  sample("H", "Upon reflection the plan upon the table is the one."),
  sample("M", "Whilst the hill stands whilst the road and the rest."),
  sample("M", "We wait whilst the people talk whilst the rest look on."),
  sample("M", "Whilst reflecting the plan whilst at the table is the one."),
];

describe("attribution", () => {
  it("counts vocabulary words case-blind against all words", () => {
    expect(wordCounts("Upon the THE whilst, upon it.", vocab)).toEqual({
      words: 6,
      counts: [2, 1, 2],
    });
  });

  it("gives an upon-heavy text to H and a whilst-heavy one to M", () => {
    const m = fit(samples);
    expect(nearest(m, wordCounts("They rest upon the matter upon the hill.", vocab))).toBe("H");
    expect(nearest(m, wordCounts("They rest whilst the matter waits whilst.", vocab))).toBe("M");
    expect(position(m, wordCounts("upon upon the", vocab))).toBeGreaterThan(0);
    expect(position(m, wordCounts("whilst whilst the", vocab))).toBeLessThan(0);
  });

  it("ranks the separating words above the shared one", () => {
    expect(markers(fit(samples), 3).at(-1)).toBe(2);
  });

  it("gets every known text right when held out", () => {
    expect(leaveOneOut(samples)).toEqual({
      correct: 6,
      total: 6,
      misses: [],
      byAuthor: [
        { author: "H", correct: 3, total: 3 },
        { author: "M", correct: 3, total: 3 },
      ],
    });
  });

  it("names the held-out text that goes to the wrong author", () => {
    const stray = sample("H", "Whilst the people wait whilst the rest look on.");
    const loo = leaveOneOut([...samples, stray]);
    expect(loo.misses).toEqual([{ index: 6, to: "M" }]);
    expect(loo.byAuthor[0]).toEqual({ author: "H", correct: 3, total: 4 });
    expect(balancedAccuracy(loo.byAuthor)).toBe((3 / 4 + 1) / 2);
  });

  it("centres on the author means, so piling up one author's texts doesn't move the centre", () => {
    const h = samples.slice(0, 3);
    const piled = fit([...h, ...h, ...h, ...samples.slice(3)]);
    fit(samples).mean.forEach((m, j) => expect(piled.mean[j]).toBeCloseTo(m));
  });
});

describe("known texts", () => {
  it("splits a block on --- lines, keeping labels and dropping empty parts", () => {
    expect(splitTexts("--- No. 1\nFirst text.\n---\n\n--- \nThird.")).toEqual([
      { label: "No. 1", text: "\nFirst text.\n" },
      { label: "Text 2", text: "\nThird." },
    ]);
    expect(splitTexts("Just one text.")).toEqual([{ label: "Text 1", text: "Just one text." }]);
  });

  it("builds the vocabulary from the known texts' most frequent words", () => {
    const c = candidatesFrom(
      [
        { author: "H", texts: [{ label: "a", toks: tokens("upon upon the the the") }] },
        { author: "M", texts: [{ label: "b", toks: tokens("whilst the") }] },
      ],
      2,
    );
    expect(c.vocab).toEqual(["the", "upon"]);
    expect(c.texts[1]).toEqual({ label: "b", author: "M", words: 2, counts: [1, 0] });
  });

  it("rolls along a text and finds where the author changes", () => {
    const m = fit(samples);
    const toks = [...tokens("upon the ".repeat(20)), ...tokens("whilst the ".repeat(20))];
    const w = rolling(m, toks, vocab, 20, 10);
    expect(w.map((x) => x.start)).toEqual([0, 10, 20, 30, 40, 50, 60]);
    expect(w[0].nearest).toBe("H");
    expect(w[6].nearest).toBe("M");
    expect(rolling(m, toks.slice(0, 19), vocab, 20, 10)).toEqual([]);
  });

  it("scores each vocabulary size and drops sizes past the vocabulary", () => {
    const known = ["H", "M"].map((author) => ({
      author,
      texts: [0, 1, 2].map((i) => ({
        label: `${author}${i}`,
        toks: tokens(
          author === "H" ? `upon the hill upon ${i} the` : `whilst the hill whilst ${i} the`,
        ),
      })),
    }));
    const curve = mfwCurve(known, [2, 4, 1000]);
    expect(curve.map((p) => p.size)).toEqual([2, 4]);
    expect(curve[1]).toMatchObject({ correct: 6, total: 6, balanced: 1 });
  });
});
