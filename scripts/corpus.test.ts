import { describe, expect, it } from "vite-plus/test";
import { readManifests } from "./corpus.ts";

const manifests = readManifests();

describe("manifests", () => {
  it("reads historical and books", () => {
    expect(manifests.map((m) => m.type).sort()).toEqual(["books", "historical"]);
  });

  it.each(manifests.map((m) => [m.type, m] as const))("%s chunks sum to 27", (_, m) => {
    expect(m.texts.reduce((n, t) => n + t.chunks, 0)).toBe(27);
  });

  it("ids are unique across manifests", () => {
    const ids = manifests.flatMap((m) => m.texts.map((t) => t.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("every text has a source", () => {
    for (const t of manifests.flatMap((m) => m.texts)) expect(t.url ?? t.path).toBeTruthy();
  });
});
