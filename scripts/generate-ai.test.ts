import { expect, test } from "vite-plus/test";
import { manifestFor, pool } from "./generate-ai.ts";

test("pool joins in order with blank lines", () => {
  expect(pool(["a\n", " b "])).toBe("a\n\nb\n");
});

test("manifest has one text per family", () => {
  const grid = { models: [{ id: "x/y", family: "x", chunks: 14 }], prompts: [] };
  const [t] = manifestFor(grid, "2026-11-28").texts;
  expect(t).toMatchObject({ author: "x/y", year: 2026, chunks: 14, licence: "generated" });
});
