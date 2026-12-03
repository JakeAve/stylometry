/// <reference types="node" />
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vite-plus/test";
import { readFileSync } from "node:fs";
import { crc32, unzip, zip } from "./zip";

test("crc32 matches the standard check value", () => {
  expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
});

test("unzip accepts the archive and returns each entry's contents", async () => {
  const big = "the quick brown fox jumps over the lazy dog\n".repeat(25_000);
  const files = [
    { path: "Ünïcödé/naïve ü.txt", data: "héllo wörld" },
    { path: "empty.txt", data: "" },
    { path: "big.txt", data: big },
  ];
  const file = join(mkdtempSync(join(tmpdir(), "zip-")), "t.zip");
  writeFileSync(file, new Uint8Array(await (await zip(files)).arrayBuffer()));
  const unzip = (...args: string[]) =>
    execFileSync("unzip", [args[0], file, ...args.slice(1)], {
      maxBuffer: 16 * 1024 * 1024,
    }).toString();
  unzip("-t");
  expect(big.length).toBeGreaterThan(1_000_000);
  expect(unzip("-p", "big.txt")).toBe(big);
  expect(unzip("-p", "empty.txt")).toBe("");
  // Wildcard, so the locale doesn't matter for the non-ASCII name.
  expect(unzip("-p", "*/*.txt")).toBe("héllo wörld");
});

const enc = new TextEncoder();
const byPath = (a: string[], b: string[]) => (a[0] < b[0] ? -1 : 1);
const bytesOf = async (b: Blob) => new Uint8Array(await b.arrayBuffer());
const sample = [
  { path: "Ünïcödé/naïve ü.txt", data: "héllo wörld" },
  { path: "empty.txt", data: "" },
  { path: "a/b.txt", data: "bee".repeat(100) },
];

test("unzip round-trips zip()", async () => {
  const got = await unzip(await zip(sample));
  expect(got.map((f) => f.path)).toEqual(sample.map((f) => f.path));
  got.forEach((f, i) => expect(f.bytes).toEqual(enc.encode(sample[i].data)));
});

test("unzip finds the end record behind a comment", async () => {
  const b = await bytesOf(await zip(sample));
  new DataView(b.buffer).setUint16(b.length - 2, 100, true);
  const got = await unzip(new Blob([b, new Uint8Array(100)]));
  expect(got).toHaveLength(3);
});

// Fixtures (same folder `proj/`: NFD "café é.txt", sub/inner.txt, .hidden.txt; inner.txt has an xattr):
//   ditto -c -k --sequesterRsrc --keepParent proj ditto.zip
//   /usr/bin/zip -r infozip.zip proj
test("unzip reads ditto and Info-ZIP archives alike", async () => {
  const read = async (n: string) =>
    (await unzip(new Blob([readFileSync(new URL(`./fixtures/zip/${n}`, import.meta.url))])))
      .map((f) => [f.path, new TextDecoder().decode(f.bytes)])
      .sort(byPath);
  const want = [
    ["proj/café é.txt".normalize("NFC"), "alpha nfd file"],
    ["proj/sub/inner.txt", "beta nested file"],
  ].sort(byPath);
  expect(await read("ditto.zip")).toEqual(want);
  expect(await read("infozip.zip")).toEqual(want);
});

test("unzip refuses truncated and corrupt zips", async () => {
  const b = await bytesOf(await zip(sample));
  await expect(unzip(new Blob([b.slice(0, b.length >> 1)]))).rejects.toThrow("Can't read this zip");
  const bad = b.slice();
  bad[30 + enc.encode(sample[0].path).length + 2] ^= 0xff; // a deflated byte of entry 1
  await expect(unzip(new Blob([bad]))).rejects.toThrow("Can't read this zip");
});
