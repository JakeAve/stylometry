import { describe, expect, it } from "vite-plus/test";
import {
  addMessage,
  applyReview,
  fingerprint,
  matchAuthor,
  planAdd,
  readAll,
  readText,
  stripHeader,
  type Context,
} from "./intake";

const ctx = (authors: string[] = [], over: Partial<Context> = {}): Context => ({
  authors,
  aliases: {},
  existing: new Set(),
  split: true,
  ...over,
});
const prose = (words: number) =>
  Array.from({ length: words / 10 }, () => "The tin man walked down the road to the city.").join(
    " ",
  );

describe("stripHeader", () => {
  it("takes title and author from a Project Gutenberg header and drops the licence", () => {
    const raw = [
      "The Project Gutenberg eBook of Some Tale\r",
      "Title: Some Tale\r",
      "Author: Jane Q. Writer\r",
      "*** START OF THE PROJECT GUTENBERG EBOOK SOME TALE ***\r",
      "Once upon a time.\r",
      "*** END OF THE PROJECT GUTENBERG EBOOK SOME TALE ***\r",
      "Licence text.",
    ].join("\n");
    expect(stripHeader(raw)).toEqual({
      text: "Once upon a time.",
      title: "Some Tale",
      author: "Jane Q. Writer",
    });
  });

  it("reads front matter and a 'by X' line", () => {
    expect(stripHeader("---\ntitle: Notes\nauthor: 'Ann Lee'\n---\nBody.").author).toBe("Ann Lee");
    const by = stripHeader("A Tale\n\nby L. Frank Baum\n\nBy the time it ended, all slept.");
    expect(by.author).toBe("L. Frank Baum");
    expect(by.text).not.toContain("Baum");
    expect(stripHeader("OZMA\n\n   BY\n RUTH PLUMLY THOMPSON\n\nOnce.").author).toBe(
      "Ruth Plumly Thompson",
    );
  });
});

describe("matchAuthor", () => {
  const authors = { authors: ["Alma", "Baum"], aliases: { Moroni2: "Moroni" } };
  it("sets exact and alias matches, only suggests close ones", () => {
    expect(matchAuthor("baum", authors)).toEqual({ author: "Baum" });
    expect(matchAuthor("moroni2", authors)).toEqual({ author: "Moroni" });
    expect(matchAuthor("Alma the Younger", authors)).toEqual({ suggest: "Alma" });
    expect(matchAuthor("Baumm", authors)).toEqual({ suggest: "Baum" });
    expect(matchAuthor("Thompson", authors)).toEqual({});
  });
});

describe("readText", () => {
  it("doesn't split at a Markdown rule", () => {
    const r = readText("notes.md", "One part.\n\n---\n\nAnother part.", ctx());
    expect(r.pieces.map((p) => p.name)).toEqual(["notes"]);
    expect(readText("r.md", "---\n\nFirst part.\n\n---\n\nSecond.", ctx()).whole).toContain(
      "First part.",
    );
  });

  it("names a text from a front-matter name", () => {
    const r = readText(
      "Baum/Ozma/x.txt",
      `---\nauthor: Baum\ntitle: Ozma\nname: Ozma 3\n---\n\n${prose(100)}`,
      ctx(["Baum"]),
    );
    expect(r.pieces.map((p) => [p.name, p.work, p.author])).toEqual([["Ozma 3", "Ozma", "Baum"]]);
  });

  it("falls back to the work when the front-matter name is empty", () => {
    const r = readText(
      "Baum/Ozma/x.txt",
      `---\nauthor: Baum\ntitle: Ozma\nname: \n---\n\n${prose(100)}`,
      ctx(["Baum"]),
    );
    expect(r.pieces.map((p) => p.name)).toEqual(["Ozma"]);
  });

  it("makes marker names works under the file author unless they are authors", () => {
    const oz = readText(
      "baum/oz.txt",
      "--- wizard 01\nA girl.\n--- wizard 02\nA storm.\n--- land 01\nA boy.",
      ctx(["Baum"]),
    );
    expect(oz.voices).toEqual(["wizard", "land"]);
    expect(oz.pieces.map((p) => [p.name, p.work, p.author])).toEqual([
      ["wizard 01", "wizard", "Baum"],
      ["wizard 02", "wizard", "Baum"],
      ["land 01", "land", "Baum"],
    ]);
    const bom = readText(
      "nephi.txt",
      "--- Nephi 01\nI did go.\n--- Zed 01\nAnd so.",
      ctx(["Nephi"]),
    );
    expect(bom.found).toBe("markers");
    expect(bom.pieces.map((p) => [p.work, p.author])).toEqual([
      ["nephi", "Nephi"],
      ["Zed", "Nephi"],
    ]);
  });

  it("keeps a joined file whole when a later piece holds a Gutenberg header", () => {
    const joined = readText(
      "oz.txt",
      "--- wizard 01\nA girl.\n--- glinda 01\nTitle: Glinda\n*** START OF THE PROJECT GUTENBERG EBOOK ***\nA witch.",
      ctx(),
    );
    expect(joined.pieces.map((p) => p.name)).toEqual(["wizard 01", "glinda 01"]);
  });

  it("takes an author from a folder only on an exact match, never from a loose file name", () => {
    const authors = ctx(["Baum"]);
    expect(readText("oz/baum/zixi.txt", "Text.", authors)).toMatchObject({
      author: "Baum",
      found: "folder",
    });
    expect(readText("downloads/zixi.txt", "Text.", authors)).toMatchObject({
      author: "",
      found: "none",
      suggest: "downloads",
    });
    expect(readText("baum-known.txt", "Text.", authors)).toMatchObject({
      author: "",
      found: "none",
    });
  });

  it("splits a long file into ~2,000-word texts and flags repeats", () => {
    const long = readText("long.txt", prose(42000), ctx());
    expect(long.pieces).toHaveLength(21);
    expect(long.pieces[0].name).toBe("long 01");
    expect(readText("long.txt", prose(42000), ctx([], { split: false })).pieces).toHaveLength(1);

    const again = readText(
      "x.txt",
      "Seen  before.\n",
      ctx([], { existing: new Set([fingerprint("Seen before.")]) }),
    );
    expect(again.pieces[0].duplicate).toBe(true);
  });
});

describe("planAdd", () => {
  const oz = () =>
    readText(
      "oz.txt",
      "--- wizard 01\nA girl.\n--- wizard 02\nA storm.\n--- land 01\nA boy.",
      ctx(),
    );

  it("forces a dropped-on author, skips repeats and names unreadable files", () => {
    const items = [
      oz(),
      ...readAll(
        [
          { path: "copy.txt", text: "A boy." },
          { path: "cover.pdf", skipped: "Can't read .pdf files yet" },
        ],
        ctx(),
      ),
    ];
    const plan = planAdd(items, new Set([fingerprint("A girl.")]), { author: "Thompson" });
    expect(plan.pieces.map((p) => [p.name, p.work, p.author])).toEqual([
      ["wizard 02", "wizard", "Thompson"],
      ["land 01", "land", "Thompson"],
    ]);
    expect(addMessage(plan, "Thompson")).toBe(
      "Added 2 texts to Thompson. 2 skipped, already in this project. cover.pdf can't be read.",
    );
  });

  it("gives a one-voice file's texts the author its row picks", () => {
    const alma = readText(
      "alma.txt",
      "--- Alma 01\nI did go.\n--- Alma 02\nAnd so.",
      ctx(["Alma"]),
    );
    const pick = (author?: string) =>
      planAdd(
        applyReview([alma], { "alma.txt": { author } }, { Alma: { author: "Alma" } }, true),
        new Set(),
      ).pieces.map((p) => p.author);
    expect(pick()).toEqual(["Alma", "Alma"]);
    expect(pick("Nephi")).toEqual(["Nephi", "Nephi"]);
  });

  it("applies the review's voice matches, file author and set aside", () => {
    const plan = planAdd(
      [{ ...oz(), author: "Baum", on: false, map: { wizard: { author: "Dorothy" }, land: "out" } }],
      new Set(),
    );
    expect(plan.pieces.map((p) => [p.work, p.author, p.on])).toEqual([
      ["oz", "Dorothy", false],
      ["oz", "Dorothy", false],
    ]);
  });
});
