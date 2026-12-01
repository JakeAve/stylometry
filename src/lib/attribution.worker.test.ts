import { describe, expect, it } from "vite-plus/test";
import { candidatesFrom, chunkText, fit, leaveOneOut, tokens, wordCounts, zs } from "./attribution";
import { jobs } from "./attribution.worker";
import mark1 from "./fixtures/kjv-mark-1.txt?raw";
import { lda, pca } from "./lda";

// What crosses to a worker and back is a structured clone, so each job runs on cloned arguments
// and its result is cloned again, then compared with the fit the page used to draw.
const viaWorker = <A extends unknown[], R>(job: (...a: A) => R, ...args: A): R =>
  structuredClone(job(...structuredClone(args)));

describe("worker jobs", () => {
  const parts = chunkText(mark1, 7);
  const known = [
    { author: "A", texts: parts.slice(0, 3).map((t, i) => ({ label: `A${i}`, toks: tokens(t) })) },
    { author: "B", texts: parts.slice(3, 6).map((t, i) => ({ label: `B${i}`, toks: tokens(t) })) },
  ];
  const { vocab, texts } = candidatesFrom(known);
  const model = fit(texts);
  const tested = [wordCounts(parts[6], vocab)];

  it("fit the author and cluster maps as the page did", () => {
    expect(viaWorker(jobs.lda, model, texts, tested)).toEqual(
      lda(
        texts.map((t) => zs(model, t)),
        texts.map((t) => t.author),
        1,
      ),
    );
    expect(viaWorker(jobs.pca, model, texts, tested)).toEqual(
      pca([...texts, ...tested].map((c) => zs(model, c))),
    );
  });

  it("hold out each known text as the page did", () => {
    expect(viaWorker(jobs.loo, texts, "batch")).toEqual(leaveOneOut(texts, "batch"));
  });
});
