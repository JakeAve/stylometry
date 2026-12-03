import { uniquePath } from "./files";
import type { Project, StoredSample } from "./store";
import { worksOf } from "./works";
import { unzip, zip } from "./zip";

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

const fail = (msg: string): never => {
  throw new Error(msg);
};
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isInt = (v: unknown): v is number => Number.isInteger(v);

function mapOf<T>(v: unknown, field: string, ok: (x: unknown) => x is T, what: string) {
  if (v === undefined) return {};
  if (!isObj(v)) return fail(`"${field}" must be an object`);
  for (const [k, x] of Object.entries(v)) if (!ok(x)) fail(`"${field}" for "${k}" must be ${what}`);
  return { ...v } as Record<string, T>;
}

/** Turns untrusted JSON (an export wrapper or a bare project) into a Project, or throws naming the bad field. */
export function readProject(json: unknown, now = Date.now()): Project {
  if (!isObj(json)) return fail("Not a project");
  let p: unknown = json;
  if (json.format === FORMAT) {
    if (!isInt(json.version)) fail('"version" must be a whole number');
    if ((json.version as number) > VERSION) fail("Made by a newer version of this app.");
    p = json.project;
  }
  if (!isObj(p)) return fail('"project" must be an object');
  if (!isStr(p.key) || !/^[\w-]{1,64}$/.test(p.key))
    fail("Project key must be letters, digits, - or _ (64 at most)");
  if (!isStr(p.name)) fail("Project name must be text");
  if (!Array.isArray(p.samples)) return fail('"samples" must be a list');
  const names = p.samples.map((s) => (isObj(s) && isStr(s.name) ? s.name : ""));
  const works = worksOf(names);
  const ids = new Set<number>();
  const samples = p.samples.map((s, i): StoredSample => {
    const at = `Text ${i + 1}`;
    if (!isObj(s)) return fail(`${at} must be an object`);
    if (!isInt(s.id)) fail(`${at}: "id" must be a whole number`);
    if (ids.has(s.id as number)) fail(`${at}: "id" ${s.id as number} is used twice`);
    ids.add(s.id as number);
    for (const k of ["name", "author", "text"])
      if (!isStr(s[k])) fail(`${at}: "${k}" must be text`);
    if (typeof s.on !== "boolean") fail(`${at}: "on" must be true or false`);
    if (s.work !== undefined && !isStr(s.work)) fail(`${at}: "work" must be text`);
    return {
      id: s.id as number,
      name: s.name as string,
      author: s.author as string,
      work: (s.work as string | undefined) ?? works[i],
      text: s.text as string,
      on: s.on as boolean,
    };
  });
  let radar: Project["radar"] = null;
  if (p.radar != null) {
    if (!Array.isArray(p.radar)) fail('"radar" must be a list');
    radar = (p.radar as unknown[]).map((e, i) => {
      if (!isObj(e) || !isStr(e.key) || !isInt(e.slot))
        return fail(`Radar ${i + 1} needs a "key" and a whole-number "slot"`);
      return { key: e.key, slot: e.slot as number };
    });
  }
  if (p.hidden !== undefined && !(Array.isArray(p.hidden) && p.hidden.every((h) => isStr(h))))
    fail('"hidden" must be a list of text');
  if (p.selId !== undefined && typeof p.selId !== "number") fail('"selId" must be a number');
  return {
    key: p.key as string,
    name: p.name as string,
    updated: now,
    selId: samples.some((s) => s.id === p.selId) ? (p.selId as number) : (samples[0]?.id ?? 0),
    samples,
    radar,
    hidden: (p.hidden as string[] | undefined) ?? [],
    aliases: mapOf(p.aliases, "aliases", isStr, "text"),
    colors: mapOf(p.colors, "colors", isInt, "a whole number"),
  };
}

/** Reads a picked `.zip` export (its root `project.json`) or a bare `.json` file into a Project. */
export async function readImport(file: File): Promise<Project> {
  let text: string;
  if (/\.zip$/i.test(file.name)) {
    const entry = (await unzip(file)).find((f) => f.path === "project.json");
    if (!entry)
      return fail(
        "Not a project export. To add its texts, unzip it and drop the folder into a project.",
      );
    text = new TextDecoder().decode(entry.bytes);
  } else text = await file.text();
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return fail("This file isn't valid JSON.");
  }
  return readProject(json);
}
