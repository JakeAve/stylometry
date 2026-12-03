/// <reference types="node" />
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vite-plus/test";
import {
  exportName,
  exportProject,
  FORMAT,
  readImport,
  readProject,
  segment,
  VERSION,
} from "./bundle";
import { readText } from "./intake";
import type { Project } from "./store";
import { zip } from "./zip";

test("segment cleans one path segment", () => {
  expect(segment("a/b")).toBe("a-b");
  expect(segment("CON")).toBe("CON_");
  expect(segment("nul.draft")).toBe("nul_.draft");
  expect(segment("x.")).toBe("x");
  expect(segment("")).toBe("Untitled");
  const long = segment("😀".repeat(150));
  expect(Array.from(long)).toHaveLength(100);
  expect(long).toBe("😀".repeat(100));
});

test("exportName uses the local date", () => {
  expect(exportName({ name: "My: book" } as Project, new Date(2026, 11, 3, 23, 59))).toBe(
    "My- book-2026-12-03.zip",
  );
});

const sample = (id: number, name: string, author: string, text: string) => ({
  id,
  name,
  author,
  work: "Ozma\nof Oz",
  text,
  on: true,
});
const project: Project = {
  key: "k1",
  name: "Oz",
  updated: 1,
  selId: 1,
  samples: [
    sample(1, "Ozma 1", "Baum", "First text."),
    sample(2, "ozma 1", "Baum", "Second text."),
    sample(3, "Loose", "  ", "No author text."),
  ],
  radar: null,
  hidden: [],
};

test("zip holds project.json and one front-matter text per sample", async () => {
  const now = new Date(2026, 11, 3);
  const file = join(mkdtempSync(join(tmpdir(), "bundle-")), "t.zip");
  writeFileSync(file, new Uint8Array(await (await exportProject(project, now)).arrayBuffer()));
  const unzip = (...args: string[]) =>
    execFileSync("unzip", [args[0], file, ...args.slice(1)], {
      maxBuffer: 16 * 1024 * 1024,
    }).toString();
  const names = unzip("-Z1").trim().split("\n");
  expect(names[0]).toBe("project.json");
  expect(names.slice(1)).toEqual([
    "texts/Baum/Ozma-of Oz/Ozma 1.txt",
    "texts/Baum/Ozma-of Oz/ozma 1 (2).txt",
    "texts/No author/Ozma-of Oz/Loose.txt",
  ]);

  const json = JSON.parse(unzip("-p", "project.json"));
  expect(json).toMatchObject({ format: FORMAT, version: VERSION, exported: now.toISOString() });
  expect(json.project).toEqual(project);

  const loose = unzip("-p", "texts/No author/*/Loose.txt");
  expect(loose).not.toContain("author:");
  expect(loose).toBe("---\ntitle: Ozma of Oz\nname: Loose\n---\n\nNo author text.");

  const path = "texts/Baum/Ozma-of Oz/ozma 1 (2).txt";
  const got = readText(path, unzip("-p", "texts/Baum/*/ozma 1 (2).txt"), {
    authors: [],
    aliases: {},
    existing: new Set(),
    split: false,
  });
  expect(got.author).toBe("Baum");
  expect(got.work).toBe("Ozma of Oz");
  expect(got.pieces[0].name).toBe("ozma 1");
});

const full: Project = {
  ...project,
  samples: project.samples.map((s) => ({ ...s, work: "Ozma of Oz" })),
  radar: [{ key: "words", slot: 0 }],
  hidden: ["x"],
  aliases: { Baum: "L. Frank Baum" },
  colors: { Baum: 2 },
};

test("readProject round-trips an exported project", async () => {
  const file = join(mkdtempSync(join(tmpdir(), "bundle-")), "r.zip");
  writeFileSync(file, new Uint8Array(await (await exportProject(full)).arrayBuffer()));
  const json = JSON.parse(execFileSync("unzip", ["-p", file, "project.json"]).toString());
  expect(readProject(json, 99)).toEqual({ ...full, updated: 99 });
});

test("readProject refuses bad input, naming the field", () => {
  const bad = (p: object) => () => readProject({ ...full, ...p });
  expect(bad({ key: "a&b" })).toThrow("Project key");
  expect(bad({ samples: [full.samples[0], full.samples[0]] })).toThrow("used twice");
  expect(bad({ samples: [{ ...full.samples[0], on: "yes" }] })).toThrow('Text 1: "on"');
  expect(bad({ samples: {} })).toThrow('"samples"');
  expect(() => readProject({ format: FORMAT, version: 2, project: full })).toThrow(
    "Made by a newer version of this app.",
  );
});

const dir = join(
  execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"])
    .toString()
    .trim(),
  "..",
  ".claude/plans/dev-fixtures/projects",
);
test.skipIf(!existsSync(dir))("readProject accepts every dev fixture", () => {
  for (const f of readdirSync(dir)) {
    const p = readProject(JSON.parse(readFileSync(join(dir, f), "utf8")));
    for (const s of p.samples) expect(s.work, f).not.toBe("");
  }
});

test("readImport reads a zip export, a bare JSON file, and refuses a zip without project.json", async () => {
  const blob = await exportProject(full);
  const fromZip = await readImport(new File([blob], "X.ZIP"));
  expect(fromZip).toEqual({ ...full, updated: fromZip.updated });
  const fromJson = await readImport(new File([JSON.stringify(full)], "x.json"));
  expect(fromJson.samples).toEqual(full.samples);
  const other = await zip([{ path: "a/project.json", data: "{}" }]);
  await expect(readImport(new File([other], "x.zip"))).rejects.toThrow(
    "Not a project export. To add its texts, unzip it and drop the folder into a project.",
  );
  await expect(readImport(new File(["{"], "x.json"))).rejects.toThrow("isn't valid JSON");
});
