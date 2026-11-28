import { describe, expect, it } from "vite-plus/test";
import { isWord, tokenize } from "../src/lib/text.ts";
import { chunkParagraphs, gutenbergBody, readManifests } from "./corpus.ts";

const manifests = readManifests();

describe("manifests", () => {
  it("reads historical and books", () => {
    expect(manifests.map((m) => m.type).sort()).toEqual(["books", "historical"]);
  });

  it.each(manifests.map((m) => [m.type, m] as const))("%s chunks sum to 27", (_, m) => {
    expect(m.texts.reduce((n, t) => n + t.chunks, 0)).toBe(27);
  });

  it("ids are unique across manifests", () => {
    const ids = manifests.flatMap((m) => m.texts.map((t) => t.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("every text has a source", () => {
    for (const t of manifests.flatMap((m) => m.texts)) expect(t.url ?? t.path).toBeTruthy();
  });
});

const wc = (t: string) => tokenize(t).filter(isWord).length;
const para = (i: number) => `para${i} ` + "word ".repeat(199).trim();
const body = Array.from({ length: 100 }, (_, i) => para(i)).join("\n\n");

describe("chunkParagraphs", () => {
  it("gives n non-overlapping chunks of >= 2000 words", () => {
    const chunks = chunkParagraphs(body, 3);
    expect(chunks).toHaveLength(3);
    for (const c of chunks) expect(wc(c)).toBeGreaterThanOrEqual(2000);
    expect(new Set(chunks.flatMap((c) => c.match(/para\d+/g))).size).toBe(30);
  });

  it("starts at anchors, matching across line breaks", () => {
    const b = body.replace("para40 word", "para40 word\nzebra\nquark");
    const chunks = chunkParagraphs(b, 2, ["para70", "zebra quark"]);
    expect(chunks[0].startsWith("para70")).toBe(true);
    expect(chunks[1].startsWith("para40")).toBe(true);
    expect(() => chunkParagraphs(b, 1, ["missing"])).toThrow();
    expect(() => chunkParagraphs(b, 3, ["para70", "para40"])).toThrow("anchors");
  });

  it("throws when the body is too short", () => {
    expect(() => chunkParagraphs(body, 11)).toThrow();
  });
});

describe("gutenbergBody", () => {
  it("strips markers and CRLF", () => {
    const raw =
      "head\r\n*** START OF THE PROJECT ***\r\nbody\r\n*** END OF THE PROJECT ***\r\ntail";
    expect(gutenbergBody(raw)).toBe("body");
    expect(gutenbergBody("a\r\nb")).toBe("a\nb");
  });
});
