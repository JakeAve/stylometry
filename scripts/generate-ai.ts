import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import type { Manifest } from "./corpus.ts";

type Grid = {
  models: { id: string; family: string; chunks: number }[];
  prompts: { id: string; text: string }[];
};

const ROOT = new URL("../", import.meta.url);
const outFile = (family: string, prompt: string) =>
  new URL(`corpus/ai/outputs/${family}/${prompt}.txt`, ROOT);

/** Join a family's outputs with blank lines, in prompt order. */
export function pool(texts: string[]): string {
  return texts.map((t) => t.trim()).join("\n\n") + "\n";
}

export function manifestFor(grid: Grid, generated: string): Manifest {
  return {
    type: "ai",
    texts: grid.models.map((m) => ({
      id: `ai-${m.family}`,
      title: `AI prose (${m.id})`,
      author: m.id,
      year: Number(generated.slice(0, 4)),
      licence: "generated",
      chunks: m.chunks,
      path: `corpus/ai/${m.family}.txt`,
      model: m.id,
      generated,
    })),
  };
}

async function generate(base: string, key: string, model: string, prompt: string) {
  const res = await fetch(`${base.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "corpus-fetch/0.1",
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({ model, messages: [{ role: "user", content: prompt }] }),
  });
  if (res.status !== 200) throw new Error(`${model}: HTTP ${res.status}`);
  const choice = ((await res.json()) as { choices?: any[] }).choices?.[0];
  if (!choice?.message?.content) throw new Error(`${model}: empty response`);
  if (choice.finish_reason === "length") throw new Error(`${model}: output truncated`);
  return choice.message.content as string;
}

async function main() {
  const grid: Grid = JSON.parse(readFileSync(new URL("corpus/ai/grid.json", ROOT), "utf8"));
  const pairs = grid.models.flatMap((m) => grid.prompts.map((p) => ({ m, p })));

  if (process.argv.includes("--dry-run")) {
    for (const { m, p } of pairs) {
      const skip = existsSync(outFile(m.family, p.id)) ? " (exists, skipped)" : "";
      console.log(`${m.id} x ${p.id}${skip}`);
    }
    console.log(`${pairs.length} pairs`);
    return;
  }

  if (process.argv.includes("--pool")) {
    writePooled(grid);
    return;
  }

  const base = process.env.AI_BASE_URL;
  const key = process.env.AI_API_KEY;
  const missing = [!base && "AI_BASE_URL", !key && "AI_API_KEY"].filter(Boolean);
  if (missing.length) {
    console.error(`missing environment variable(s): ${missing.join(", ")}`);
    process.exit(1);
  }

  for (const { m, p } of pairs) {
    const file = outFile(m.family, p.id);
    if (existsSync(file)) continue;
    const text = await generate(base!, key!, m.id, p.text);
    mkdirSync(new URL("./", file), { recursive: true });
    writeFileSync(file, text.trim() + "\n");
    console.log(`generated ${m.family}/${p.id}`);
  }

  writePooled(grid);
}

// Pasted or generated outputs -> one text per family plus the manifest.
function writePooled(grid: Grid) {
  for (const m of grid.models) {
    const parts = grid.prompts.map((p) => readFileSync(outFile(m.family, p.id), "utf8"));
    writeFileSync(new URL(`corpus/ai/${m.family}.txt`, ROOT), pool(parts));
  }
  const generated = new Date().toISOString().slice(0, 10);
  writeFileSync(
    new URL("corpus/manifest/ai.json", ROOT),
    JSON.stringify(manifestFor(grid, generated), null, 2) + "\n",
  );
  console.log("pooled and wrote corpus/manifest/ai.json");
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
