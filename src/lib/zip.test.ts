/// <reference types="node" />
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vite-plus/test";
import { crc32, zip } from "./zip";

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
