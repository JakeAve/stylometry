import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { isWord, tokenize } from "../src/lib/text.ts";
import { element, htmlText, readManifests } from "./corpus.ts";

type Site = {
  /** Narrow the page before `htmlText` when `<article>`/`<main>` holds more than the post. */
  pick?: (html: string) => string;
  /** Drop this paragraph and everything after it. */
  stop?: RegExp;
  /** Drop paragraphs matching this. */
  drop?: RegExp;
  /** Milliseconds between requests; robots.txt `Crawl-delay` where set. */
  delay?: number;
};

const SITES: Record<string, Site> = {
  // Archived pages end in licence and archive notices; "—Name" lines are pull-quote credits.
  "en.wikinews.org": {
    stop: /^(Have an opinion on this story\?|This page is archived|The text of this article|Got a correction\?)/,
    drop: /^—/,
    // Reference marks and bare "[1]" external links.
    pick: (h) =>
      h
        .replace(/<sup\b[\s\S]*?<\/sup>/gi, "")
        .replace(/<a class="external autonumber"[^>]*>[^<]*<\/a>/g, ""),
  },
  "news.mongabay.com": {
    delay: 10_000,
    stop: /^(banner image|feedback:|citations?:|references?:|editor’s note|correction:|this (article|story) was first)/i,
    // Author bios and media captions.
    drop: /^[A-Z][\w.'’ -]{2,40} is (a|an|the) [^.]*\b(journalist|writer|reporter|editor|fellow|correspondent|producer)\b|^(This audio clip|Video of)|courtesy of Google Earth/i,
  },
  // No <article>/<main>: the post is div.entry, comments follow it.
  "www.oblomovka.com": { pick: (h) => from(h, '<div class="entry"', "div"), drop: /^\d \S/ },
  // Course and workshop plugs at the end of posts.
  "zenhabits.net": {
    stop: /^(Zen Dharma talk|Fearless Purpose Online Workshop|Fearless Training Program:|If you’d like help with mindfulness|This is the training I’m doing myself)/,
  },
  // Image credits and unexpanded video shortcodes.
  "archive.dougbelshaw.com": { drop: /^\(?(cc[- ]|image\b|photo\b)|^\[youtube/i },
  "stevepavlina.com": { stop: /^Receive Steve's new articles by email/ },
  // <main> also holds a feed of later stories; the article body is the first div.wsw.
  "www.voanews.com": {
    pick: (h) => from(h, '<div class="wsw">', "div"),
    drop: /^(RFE\/RL and VOA are both|Correction and update:)/,
  },
  // Essay body only: cut at the trailing sections, drop footnote marks and "247ya" date subscripts.
  "gwern.net": {
    pick: (h) =>
      h
        .split(/<section id="(?:see-also|external-links|appendix|footnotes)"/)[0]
        .replace(/<(sup|sub)\b[\s\S]*?<\/\1>/gi, ""),
  },
  // A day's post is <hr>-separated sections; keep the essays, not the link lists and colophon.
  "pluralistic.net": {
    pick: (h) =>
      (element(h, "article") ?? "")
        .split(/<hr\b[^>]*>/)
        .filter((s) => /<h1>/.test(s) && !PLURALISTIC_SKIP.test(s))
        .join(""),
    // Whole-paragraph quotations (his blockquotes are plain <p>s), image credits, book blurbs.
    drop: /^["“][\s\S]*["”]$|^\(Image\b|^Attack Surface is a standalone novel|^(I just posted a new podcast|My latest podcast|This week on my podcast|I'm coming to the BC|\(and if you can't make it)/,
  },
};

const PLURALISTIC_SKIP =
  /<h1>\s*(Today's links|Hey look at this|This day in history|Colophon|How to get Pluralistic|Upcoming appearances|Recent appearances|Latest books|Upcoming books)/i;

/** The first `<tag>` at or after `marker`, or "" if the marker is missing. */
function from(html: string, marker: string, tag: string): string {
  const i = html.indexOf(marker);
  return i < 0 ? "" : `<${tag}>${element(html.slice(i), tag) ?? ""}</${tag}>`;
}

/** Paragraphs of the post, minus headings, share buttons and datelines (no closing punctuation). */
export function pageText(url: string, html: string): string {
  const site = SITES[new URL(url).hostname] ?? {};
  // Block quotes are someone else's prose (and embedded tweets), not the author's.
  html = html.replace(/<blockquote\b[\s\S]*?<\/blockquote\s*>/gi, "");
  const paras = htmlText(site.pick ? site.pick(html) : html).split("\n\n");
  const end = site.stop ? paras.findIndex((p) => site.stop!.test(p)) : -1;
  return paras
    .slice(0, end < 0 ? undefined : end)
    .filter((p) => /\p{L}.*[.!?…"”’)\]]$/u.test(p) && !site.drop?.test(p))
    .join("\n\n");
}

const ROOT = new URL("../", import.meta.url);
export const cacheFile = (url: string) =>
  new URL(
    `corpus/raw/web/${createHash("sha256").update(url).digest("hex").slice(0, 16)}.html`,
    ROOT,
  );

if (import.meta.main) {
  for (const m of readManifests()) {
    if (m.type !== "news" && m.type !== "blogs") continue;
    for (const t of m.texts) {
      if (!t.path || !t.articles) continue;
      const out = new URL(t.path, ROOT);
      if (existsSync(out)) continue;
      const parts: string[] = [];
      const failures: string[] = [];
      for (const a of t.articles) {
        try {
          const cache = cacheFile(a.url);
          if (!existsSync(cache)) {
            await new Promise((r) => setTimeout(r, SITES[new URL(a.url).hostname]?.delay ?? 2000));
            const res = await fetch(a.url, { headers: { "User-Agent": "corpus-fetch/0.1" } });
            if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
            mkdirSync(new URL("./", cache), { recursive: true });
            writeFileSync(cache, await res.text());
          }
          const text = pageText(a.url, readFileSync(cache, "utf8"));
          if (!text) throw new Error("no text");
          parts.push(text);
        } catch (e) {
          failures.push(`${a.url}: ${(e as Error).message}`);
        }
      }
      // A partial text would silently change the chunks, so write all of it or none.
      if (failures.length) {
        console.warn(
          `warning: skipped ${t.path}: ${failures.length} of ${t.articles.length} articles unavailable\n  ${failures.join("\n  ")}`,
        );
        continue;
      }
      const body = parts.join("\n\n") + "\n";
      const hash = createHash("sha256").update(body).digest("hex");
      mkdirSync(new URL("./", out), { recursive: true });
      writeFileSync(out, body);
      const words = tokenize(body).filter(isWord).length;
      if (t.sha256 && t.sha256 !== hash) {
        // Pages change; the pinned values belong to the frozen reference.
        console.warn(`warning: ${t.path} differs from the pinned sha256; manifest left as is`);
      } else {
        t.words = words;
        t.sha256 = hash;
      }
      console.log(`wrote ${t.path}: ${t.articles.length} articles, ${words} words`);
    }
    writeFileSync(
      new URL(`corpus/manifest/${m.type}.json`, ROOT),
      JSON.stringify(m, null, 2) + "\n",
    );
  }
}
