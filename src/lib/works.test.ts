import { describe, expect, it } from "vite-plus/test";
import { groupRows, worksOf } from "./works";

describe("worksOf", () => {
  it("strips a shared trailing number", () => {
    expect(worksOf(["wizard 01", "wizard 02", "Alma-12", "Alma-13", "Text 1"])).toEqual([
      "wizard",
      "wizard",
      "Alma",
      "Alma",
      "Text 1",
    ]);
  });

  it("keeps a name with no number or no partner", () => {
    expect(worksOf(["Pride and Prejudice", "Madison 37-39"])).toEqual([
      "Pride and Prejudice",
      "Madison 37-39",
    ]);
  });
});

describe("groupRows", () => {
  it("groups author › work in first-appearance order, no author last", () => {
    const rows = [
      { author: "", work: "royal", id: 1 },
      { author: "Baum", work: "wizard", id: 2 },
      { author: "Thompson", work: "cowardly", id: 3 },
      { author: "Baum", work: "land", id: 4 },
      { author: "Baum", work: "wizard", id: 5 },
    ];
    const g = groupRows(rows);
    expect(g.map((x) => x.author)).toEqual(["Baum", "Thompson", ""]);
    expect(g[0].works.map((w) => [w.work, w.rows.map((r) => r.id)])).toEqual([
      ["wizard", [2, 5]],
      ["land", [4]],
    ]);
  });
});
