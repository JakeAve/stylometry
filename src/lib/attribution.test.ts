import { describe, expect, it } from "vite-plus/test";
import {
  candidatesFrom,
  chunkText,
  balancedAccuracy,
  fit,
  leaveOneOut,
  markers,
  mfwCurve,
  nearest,
  nearestFew,
  pickBaseline,
  position,
  rolling,
  splitTexts,
  tokens,
  wordCounts,
  zs,
  type KnownText,
} from "./attribution";
import { referenceWords, reference, WORD_COUNT } from "./reference";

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

  it("holds out only authors with two or more texts", () => {
    const loo = leaveOneOut([...samples, sample("J", "Whilst upon the road the rest.")]);
    expect(loo.total).toBe(6);
    expect(loo.byAuthor.map((a) => a.author)).toEqual(["H", "M"]);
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

describe("chunks", () => {
  it("cuts at sentence ends into about equal pieces, losing no words", () => {
    const text = "One two three. Four five six. Seven eight nine. Ten eleven twelve.";
    expect(chunkText(text, 2)).toEqual([
      "One two three. Four five six. Seven eight nine.",
      "Ten eleven twelve.",
    ]);
    expect(chunkText(text, 3).join(" ")).toBe(text);
    // No sentence ends: still n pieces, cut between words.
    expect(chunkText("a b c d e f g h i j k l", 3)).toHaveLength(3);
  });
});

describe("reference baseline", () => {
  const rv = reference.words.vocab;
  const [a, b] = [rv[40], rv[41]];
  // 200 common filler words and 20 of the marker word.
  const text = (marker: string) => ({
    label: marker,
    toks: [...Array(200)].map((_, i) => rv[i % 10]).concat(Array(20).fill(marker)),
  });
  const known = [
    { author: "H", texts: [text(a), text(a)] },
    { author: "M", texts: [text(b)] },
  ];

  it("picks the batch only when every author has two texts", () => {
    expect(pickBaseline(known.flatMap((k) => k.texts.map(() => ({ author: k.author }))))).toBe(
      "reference",
    );
    const two = known.map((k) => ({ ...k, texts: [...k.texts, ...k.texts].slice(0, 2) }));
    expect(pickBaseline(two.flatMap((k) => k.texts.map(() => ({ author: k.author }))))).toBe(
      "batch",
    );
  });

  it("fits two texts by one author and one by another, and says it used the reference", () => {
    const c = candidatesFrom(known, undefined, "reference");
    expect(c.vocab).toEqual(rv.slice(0, WORD_COUNT));
    const m = fit(c.texts, "reference");
    expect(m.baseline).toBe("reference");
    expect(m.mean).toEqual(referenceWords(WORD_COUNT).mean);
    expect(nearest(m, countOf(c.vocab, a))).toBe("H");
    expect(nearest(m, countOf(c.vocab, b))).toBe("M");
  });

  it("clips z-scores at 3, which the batch baseline does not", () => {
    const c = candidatesFrom(known, undefined, "reference");
    const m = fit(c.texts, "reference");
    const huge = countOf(c.vocab, a, 500);
    expect(Math.max(...zs(m, huge))).toBe(3);
    expect(
      fit(candidatesFrom(known.map((k) => ({ ...k, texts: [...k.texts, ...k.texts] }))).texts)
        .baseline,
    ).toBe("batch");
  });
});

function countOf(vocab: string[], word: string, n = 20) {
  return { words: 1000, counts: vocab.map((w) => (w === word ? n : 0)) };
}

describe("nearestFew", () => {
  it("lists each row's closest others, skipping itself, ties in index order", () => {
    const d = [
      [0, 0.5, 0.2, 0.5],
      [0.5, 0, 0.9, 0.1],
      [0.2, 0.9, 0, 0.3],
      [0.5, 0.1, 0.3, 0],
    ];
    expect(nearestFew(d, 2).map((r) => r.map((x) => x.j))).toEqual([
      [2, 1],
      [3, 0],
      [0, 3],
      [1, 2],
    ]);
    expect(nearestFew(d, 9)[0]).toEqual([
      { j: 2, v: 0.2 },
      { j: 1, v: 0.5 },
      { j: 3, v: 0.5 },
    ]);
  });
});
