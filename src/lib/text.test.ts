import { describe, expect, it } from "vite-plus/test";
import { clean, isWord, rawTokens, sentences, tokenize, withoutQuoted } from "./text";

describe("tokenize", () => {
  it("keeps apostrophes inside words", () => {
    expect(tokenize("Don't o'er")).toEqual(["don't", "o'er"]);
  });
  it("splits hyphenated words", () => {
    expect(tokenize("to-day")).toEqual(["to", "day"]);
  });
  it("keeps original case in rawTokens", () => {
    expect(rawTokens("The End")).toEqual(["The", "End"]);
  });
  it("numbers are tokens but not words", () => {
    expect(tokenize("in 1611")).toEqual(["in", "1611"]);
    expect(isWord("1611")).toBe(false);
    expect(isWord("in")).toBe(true);
  });
});

describe("clean", () => {
  it("removes verse numbers", () => {
    const { text, quoted } = clean("1:1 In the beginning God created the heaven and the earth.");
    expect(text).toBe("In the beginning God created the heaven and the earth.");
    expect(quoted).toEqual([]);
  });
  it("joins KJV verses and strips verse numbers mid-line", () => {
    const t = clean("1:1 And he said unto them,\n\n1:2 Go ye into the city and wait.").text;
    expect(t).toBe("And he said unto them, Go ye into the city and wait.");
    expect(sentences(t)).toHaveLength(1);
    expect(clean("the Son of God; 1:2\nAs it is written, 1:3 The voice").text).toBe(
      "the Son of God; As it is written, The voice",
    );
  });
  it("spares paragraphs ending in a colon", () => {
    expect(clean("He wrote as follows:\n\nDear sir, I am well.").text).toBe(
      "He wrote as follows:\n\nDear sir, I am well.",
    );
  });
  it("removes URLs", () => {
    expect(clean("See https://example.com/a?b=1 now.").text).toBe("See now.");
  });
  it("removes headings between blank lines, keeps paragraphs apart", () => {
    const raw = "Chapter One\n\nIt was dark.\n\nIt was late.\n\nTHE END";
    expect(clean(raw).text).toBe("It was dark.\n\nIt was late.");
  });
  it("keeps short sentences that end in punctuation", () => {
    expect(clean("Intro.\n\nIt was dark.").text).toBe("Intro.\n\nIt was dark.");
  });
  it("keeps a lone paragraph", () => {
    expect(clean("Hello world").text).toBe("Hello world");
  });
  it("normalizes quotes, dashes and line endings", () => {
    expect(clean("“Don’t”--he said – ok.\r\n\r\nNext — one.").text).toBe(
      '"Don\'t"—he said — ok.\n\nNext — one.',
    );
  });
});

describe("quoted spans", () => {
  const quotes = (raw: string) => {
    const c = clean(raw);
    return c.quoted.map((s) => c.text.slice(s.start, s.end));
  };
  it("finds curly-quoted speech, marks included", () => {
    expect(quotes("He said “we should all go home now” and left.")).toEqual([
      '"we should all go home now"',
    ]);
  });
  it("finds straight-quoted speech", () => {
    expect(quotes('"Come here at once, boy," she said. "Right now, please, today."')).toEqual([
      '"Come here at once, boy,"',
      '"Right now, please, today."',
    ]);
  });
  it("skips scare quotes", () => {
    expect(quotes("It was a “good” idea.")).toEqual([]);
  });
  it("gives no spans to an unbalanced paragraph", () => {
    expect(quotes('"We should all go home now," he said. "And then\n\nNo more.')).toEqual([]);
  });
  it("follows speech continued across two paragraphs", () => {
    const raw = "“I went to the old house first.\n\n“Then I came back here.” He sat.";
    expect(quotes(raw)).toEqual(['"I went to the old house first.', '"Then I came back here."']);
  });
  it("is empty without quotes", () => {
    expect(clean("No speech here at all.").quoted).toEqual([]);
  });
  it("withoutQuoted keeps only narration", () => {
    expect(withoutQuoted(clean("He said “we should all go home now” and left."))).toBe(
      "He said  and left.",
    );
  });
});

describe("sentences", () => {
  it("splits after no. and a URL's trailing period", () => {
    expect(sentences("He said no. Then he left.")).toHaveLength(2);
    expect(sentences(clean("See https://x.org. Then go.").text)).toHaveLength(2);
  });
  it("splits on terminal punctuation before a capital", () => {
    expect(sentences("It rained. We left! Why?")).toEqual(["It rained.", "We left!", "Why?"]);
  });
  it("does not split after titles or initials", () => {
    expect(sentences("Mr. Smith came.")).toEqual(["Mr. Smith came."]);
    expect(sentences("J. R. Tolkien wrote it.")).toEqual(["J. R. Tolkien wrote it."]);
  });
  it("splits after a sentence-final I", () => {
    expect(sentences("So did I. He left.")).toEqual(["So did I.", "He left."]);
  });
  it("does not split inside numbers", () => {
    expect(sentences("Pi is 3.14 roughly.")).toEqual(["Pi is 3.14 roughly."]);
  });
  it("keeps a quote with its tag, splits after it before a capital", () => {
    expect(sentences('"Stop!" he said.')).toEqual(['"Stop!" he said.']);
    expect(sentences('"Stop!" He left.')).toEqual(['"Stop!"', "He left."]);
  });
  it("splits after an ellipsis before a capital", () => {
    expect(sentences("He paused... Then he spoke.")).toEqual(["He paused...", "Then he spoke."]);
  });
  it("treats a blank line as a hard break", () => {
    expect(sentences("first para\n\nsecond para")).toEqual(["first para", "second para"]);
  });
});
