import { describe, expect, it } from "vite-plus/test";
import { CAP, assignSlots, authorTexts, defaultKeys, liveKeys, type Candidate } from "./entries";

const c = (id: number, author = "", words = 500, on = true): Candidate => ({
  id,
  author,
  on,
  words,
});

describe("defaultKeys", () => {
  it("puts unknowns first, then authors in first-appearance order", () => {
    const samples = [c(1, "Ann"), c(2), c(3, "Bob"), c(4, "Ann"), c(5)];
    expect(defaultKeys(samples, 100)).toEqual(["s:2", "s:5", "a:Ann", "s:3"]);
  });

  it("makes a one-text author an s: key", () => {
    expect(defaultKeys([c(1, "Ann"), c(2, "Ann", 500, false)], 100)).toEqual(["s:1"]);
  });

  it("leaves out unticked and short samples, pooling an author's words", () => {
    const samples = [
      c(1, "", 50),
      c(2, "", 500, false),
      c(3, "Ann", 60),
      c(4, "Ann", 60),
      c(5, "Bob", 50),
    ];
    expect(defaultKeys(samples, 100)).toEqual(["a:Ann"]);
    expect(defaultKeys(samples, 200)).toEqual([]);
  });

  it("caps at 10", () => {
    const samples = Array.from({ length: 15 }, (_, i) => c(i + 1));
    expect(defaultKeys(samples, 100)).toHaveLength(CAP);
  });
});

describe("authorTexts", () => {
  it("lists ticked ids per named author", () => {
    expect(authorTexts([c(1, "Ann"), c(2), c(3, "Ann", 500, false), c(4, "Ann")])).toEqual(
      new Map([["Ann", [1, 4]]]),
    );
  });
});

describe("liveKeys", () => {
  it("drops stale keys and keeps order", () => {
    const samples = [
      c(1, "Ann"),
      c(2, "Bob"),
      c(3, "Bob"),
      c(4, "", 10),
      c(5, "", 500, false),
      c(6),
    ];
    const keys = ["s:6", "a:Ann", "s:9", "a:Bob", "s:4", "s:5", "s:1"];
    expect(liveKeys(keys, samples, 100)).toEqual(["s:6", "a:Bob", "s:1"]);
  });
});

describe("assignSlots", () => {
  it("keeps slots stable when a key is removed and fills the lowest free slot", () => {
    const first = assignSlots(["s:1", "s:2", "s:3"], []);
    expect(first.map((e) => e.slot)).toEqual([1, 2, 3]);
    const second = assignSlots(["s:1", "s:3"], first);
    expect(second).toEqual([
      { key: "s:1", slot: 1 },
      { key: "s:3", slot: 3 },
    ]);
    expect(assignSlots(["s:1", "s:3", "a:Ann"], second)).toEqual([
      { key: "s:1", slot: 1 },
      { key: "s:3", slot: 3 },
      { key: "a:Ann", slot: 2 },
    ]);
  });
});
