/// <reference types="node" />
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vite-plus/test";
import { exportName, exportProject, FORMAT, segment, VERSION } from "./bundle";
import { readText } from "./intake";
import type { Project } from "./store";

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
