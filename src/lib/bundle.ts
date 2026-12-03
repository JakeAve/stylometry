import { uniquePath } from "./files";
import type { Project } from "./store";
import { zip } from "./zip";

export const FORMAT = "stylometry-project";
export const VERSION = 1;

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?=\.|$)/i;
const trimEnd = (s: string) => s.replace(/[. ]+$/, "");

/** One path segment safe on every OS: no separators, controls or reserved names; at most 100 characters. */
export function segment(s: string): string {
  // eslint-disable-next-line no-control-regex -- control characters are the point
  let out = trimEnd(s.replace(/[/\\:*?"<>|\u0000-\u001f\u007f]/g, "-").trim());
  out = trimEnd(Array.from(out).slice(0, 100).join(""));
  out = out.replace(RESERVED, "$&_");
  return out || "Untitled";
}

const pad = (n: number) => String(n).padStart(2, "0");

/** `<project>-<YYYY-MM-DD>.zip`, with the local date. */
export function exportName(p: Project, now = new Date()): string {
  const day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return `${segment(p.name)}-${day}.zip`;
}

// Paths compare case-insensitively (macOS, Windows) while keeping their own case.
class Folded extends Set<string> {
  has(s: string) {
    return super.has(s.toLowerCase());
  }
  add(s: string) {
    return super.add(s.toLowerCase());
  }
}

const oneLine = (s: string) => s.replace(/[\r\n]/g, " ");

export async function exportProject(p: Project, now = new Date()): Promise<Blob> {
  const taken = new Folded();
  const files: { path: string; data: string }[] = [
    {
      path: "project.json",
      data: JSON.stringify(
        { format: FORMAT, version: VERSION, exported: now.toISOString(), project: p },
        null,
        2,
      ),
    },
  ];
  for (const s of p.samples) {
    const author = s.author.trim() ? segment(s.author) : "No author";
    const path = uniquePath(`texts/${author}/${segment(s.work)}/${segment(s.name)}.txt`, taken);
    const head = [
      "---",
      ...(s.author.trim() ? [`author: ${oneLine(s.author)}`] : []),
      `title: ${oneLine(s.work)}`,
      `name: ${oneLine(s.name)}`,
      "---",
    ];
    files.push({ path, data: `${head.join("\n")}\n\n${s.text}` });
  }
  return zip(files, now);
}
