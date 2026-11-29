import { describe, expect, it } from "vite-plus/test";
import { isWord, tokenize } from "../src/lib/text.ts";
import { chunkParagraphs, gutenbergBody, htmlText, readManifests } from "./corpus.ts";

const manifests = readManifests();

describe("manifests", () => {
  it("reads all five source types", () => {
    expect(manifests.map((m) => m.type).sort()).toEqual([
      "ai",
      "blogs",
      "books",
      "historical",
      "news",
    ]);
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

describe("htmlText", () => {
  it("takes the article, not the nav or footer", () => {
    const html = `<html><body><nav><p>Home</p></nav>
      <article><h1>Title</h1><p>First para.</p>
      <figure><p>caption</p></figure><p class="x">Second
      para.</p><aside><p>Related</p></aside></article>
      <footer><p>Copyright</p></footer></body></html>`;
    expect(htmlText(html)).toBe("First para.\n\nSecond para.");
  });

  it("falls back to main, then body", () => {
    expect(htmlText("<body><p>Menu</p><main><p>Only main.</p></main></body>")).toBe("Only main.");
    expect(htmlText("<body><p>One<p>Two</body>")).toBe("One\n\nTwo");
    expect(htmlText("<main><p>One<br />\n <br />Two<br>three</p></main>")).toBe("One\n\nTwo three");
  });

  it("strips links and scripts and decodes entities", () => {
    const html = `<main><p>A <a href="/x">link</a> &amp; &lt;tag&gt;,&nbsp;it&#8217;s &quot;q&quot; &mdash; 1&#x2013;2<script>alert("no")</script>.</p></main>`;
    expect(htmlText(html)).toBe('A link & <tag>, it’s "q" — 1–2.');
  });
});
