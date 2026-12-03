/// <reference types="node" />
import { readFileSync } from "node:fs";
import { expect, it } from "vite-plus/test";
import { collectFiles } from "./files";
import { zip } from "./zip";

const file = (name: string, body: BlobPart) => new File([body], name);
const fileEntry = (fullPath: string, f: File) => ({
  isFile: true,
  isDirectory: false,
  name: f.name,
  fullPath,
  file: (ok: (f: File) => void) => ok(f),
});
// Hands its children back in two batches, then none, as Chrome's readEntries does.
const dirEntry = (fullPath: string, children: object[]) => ({
  isFile: false,
  isDirectory: true,
  name: fullPath.split("/").at(-1),
  fullPath,
  createReader: () => {
    const batches = [children.slice(0, 1), children.slice(1), []];
    return { readEntries: (ok: (e: object[]) => void) => ok(batches.shift() ?? []) };
  },
});
const item = (entry: object | null, f?: File) => ({
  webkitGetAsEntry: () => entry,
  getAsFile: () => f ?? null,
});

it("flattens folders, decodes Latin-1, ignores dotfiles and skips what it can't read", async () => {
  const tree = dirEntry("/oz", [
    fileEntry("/oz/.DS_Store", file(".DS_Store", "x")),
    dirEntry("/oz/baum", [
      fileEntry("/oz/baum/zixi.txt", file("zixi.txt", "Zixi of Ix.")),
      fileEntry("/oz/baum/cover.pdf", file("cover.pdf", "%PDF")),
    ]),
  ]);
  const drop = {
    items: [
      item(null, file("plain.txt", "Plain words.")),
      item(null, file("old.txt", new Uint8Array([0x63, 0x61, 0x66, 0xe9]))),
      item(null, file(".DS_Store", "x")),
      item(tree),
    ],
  } as unknown as DataTransfer;
  const seen: number[] = [];
  const got = await collectFiles(drop, (done) => seen.push(done));
  expect(got).toEqual([
    { path: "plain.txt", text: "Plain words." },
    { path: "old.txt", text: "café" },
    { path: "oz/baum/zixi.txt", text: "Zixi of Ix." },
    { path: "oz/baum/cover.pdf", skipped: "Can't read .pdf files yet" },
  ]);
  expect(seen).toEqual([4]);
  expect(await collectFiles([file("a.md", "A."), file(".hidden.txt", "B.")])).toEqual([
    { path: "a.md", text: "A." },
  ]);
});

it("keeps two dropped folders of one name apart", async () => {
  const load = (body: string) =>
    dirEntry("/load", [fileEntry("/load/01.txt", file("01.txt", body))]);
  const drop = { items: [item(load("First.")), item(load("Second."))] } as unknown as DataTransfer;
  expect((await collectFiles(drop)).map((c) => c.path)).toEqual(["load/01.txt", "load/01 (2).txt"]);
});

it("unpacks a dropped zip into its folder, skipping project.json", async () => {
  const blob = await zip([
    { path: "Baum/a.txt", data: "Ozma." },
    { path: "notes.pdf", data: "x" },
    { path: "project.json", data: "{}" },
  ]);
  expect(await collectFiles([new File([blob], "oz.zip")])).toEqual([
    { path: "oz/Baum/a.txt", text: "Ozma." },
    { path: "oz/notes.pdf", skipped: "Can't read .pdf files yet" },
  ]);
});

it("gives NFC paths and no __MACOSX from a ditto zip", async () => {
  const bytes = readFileSync(new URL("./fixtures/zip/ditto.zip", import.meta.url));
  const got = await collectFiles([new File([bytes], "ditto.zip")]);
  expect(got.map((c) => c.path)).toContain("ditto/proj/café é.txt".normalize("NFC"));
  expect(got.every((c) => c.path === c.path.normalize("NFC") && !c.path.includes("__MACOSX"))).toBe(
    true,
  );
});

it("turns a corrupt zip into one skipped row", async () => {
  const got = await collectFiles([file("bad.zip", "not a zip")]);
  expect(got).toHaveLength(1);
  expect(got[0].path).toBe("bad.zip");
  expect(got[0].skipped).toBeTruthy();
});
