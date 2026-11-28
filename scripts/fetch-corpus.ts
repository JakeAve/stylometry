import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { isWord, tokenize } from "../src/lib/text.ts";
import { readManifests } from "./corpus.ts";

const ROOT = new URL("../", import.meta.url);
const pin = process.argv.includes("--pin");
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
let failed = false;

for (const m of readManifests()) {
  const file = new URL(`corpus/manifest/${m.type}.json`, ROOT);
  for (const t of m.texts) {
    if (!t.url) continue;
    const cache = new URL(`corpus/raw/${m.type}/${t.id}.txt`, ROOT);
    let buf: Buffer | undefined;
    if (existsSync(cache)) {
      const b = readFileSync(cache);
      if (pin || (t.sha256 && sha(b) === t.sha256)) buf = b;
    }
    if (!buf) {
      await new Promise((r) => setTimeout(r, 2000));
      const res = await fetch(t.url, { headers: { "User-Agent": "corpus-fetch/0.1" } });
      if (res.status !== 200) throw new Error(`${t.url}: HTTP ${res.status}`);
      buf = Buffer.from(await res.arrayBuffer());
      mkdirSync(new URL("./", cache), { recursive: true });
      writeFileSync(cache, buf);
      console.log(`fetched ${m.type}/${t.id}`);
    }
    const hash = sha(buf);
    if (pin) {
      t.sha256 = hash;
      t.words = tokenize(buf.toString("utf8")).filter(isWord).length;
    } else if (!t.sha256 || t.sha256 !== hash) {
      console.error(
        `${m.type}/${t.id}: ${t.sha256 ? "sha256 mismatch" : "no sha256 (run with --pin)"}`,
      );
      failed = true;
    }
  }
  if (pin) writeFileSync(file, JSON.stringify(m, null, 2) + "\n");
}
process.exit(failed ? 1 : 0);
