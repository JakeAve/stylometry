import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

type Grid = {
  models: { id: string; family: string }[];
  prompts: { id: string; text: string }[];
};

const ROOT = new URL("../", import.meta.url);
const outFile = (family: string, prompt: string) =>
  new URL(`corpus/ai/outputs/${family}/${prompt}.txt`, ROOT);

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
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
