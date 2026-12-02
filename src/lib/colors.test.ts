import { describe, expect, it } from "vite-plus/test";
import { assignSeries, pickSeries } from "./colors";

describe("assignSeries", () => {
  it("colours authors in the order given, grey past ten", () => {
    const authors = Array.from({ length: 12 }, (_, i) => `A${i}`);
    const { byAuthor, free } = assignSeries(authors, {});
    expect(byAuthor.get("A0")).toBe(0);
    expect(byAuthor.get("A9")).toBe(9);
    expect(byAuthor.get("A11")).toBe(-1);
    expect(free).toEqual([]);
  });

  it("keeps picks, leaves the others on their rank's series, fills from what's left", () => {
    const { byAuthor, free } = assignSeries(["Mormon", "Jacob", "Spaulding", "Lehi"], {
      Spaulding: 0,
      Jacob: -1,
    });
    expect([...byAuthor]).toEqual([
      ["Mormon", 1],
      ["Jacob", -1],
      ["Spaulding", 0],
      ["Lehi", 3],
    ]);
    expect(free).toEqual([2, 4, 5, 6, 7, 8, 9]);
  });

  it("moves no one else when an author takes another's colour", () => {
    const authors = Array.from({ length: 11 }, (_, i) => `A${i}`);
    const { byAuthor } = assignSeries(authors, { A3: 0, A0: -1 });
    expect(byAuthor.get("A3")).toBe(0);
    expect([1, 2, 4, 5, 6, 7, 8, 9].map((i) => byAuthor.get(`A${i}`))).toEqual([
      1, 2, 4, 5, 6, 7, 8, 9,
    ]);
    expect(byAuthor.get("A10")).toBe(3); // the colour A3 left
  });

  it("ignores picks for authors no longer in the project", () => {
    expect(assignSeries(["A", "B"], { Gone: 0 }).byAuthor.get("A")).toBe(0);
  });
});

describe("pickSeries", () => {
  it("takes the colour from its holder, and goes back to automatic", () => {
    const p = pickSeries({ A: 1 }, "C", 1, "A");
    expect(p).toEqual({ A: -1, C: 1 });
    expect(pickSeries(p, "C", null)).toEqual({ A: -1 });
  });
});
