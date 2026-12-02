import { describe, expect, it } from "vite-plus/test";
import { apply, diff, History } from "./history";

type R = { id: number; author: string; text: string };
const rows = (): R[] => [
  { id: 1, author: "A", text: "one" },
  { id: 2, author: "A", text: "two" },
  { id: 3, author: "B", text: "three" },
];
const undo = (now: R[], d: ReturnType<typeof diff<R>>) => apply(now, d.before, d.at, d.after);
const redo = (now: R[], d: ReturnType<typeof diff<R>>) => apply(now, d.after, d.at, d.before);

describe("history", () => {
  it("diffs only what changed", () => {
    const before = rows();
    const after = [before[0], { ...before[1], author: "B" }, before[2]];
    const d = diff(before, after);
    expect([...d.before.keys()]).toEqual([2]);
  });

  it("undoing a relabel keeps a later text edit on another id and on the same id", () => {
    const before = rows();
    const after = before.map((r) => (r.id === 2 ? { ...r, author: "B" } : r));
    const d = diff(before, after);
    const now = after.map((r) => (r.id !== 1 ? { ...r, text: r.text + "!" } : r));
    const back = undo(now, d);
    expect(back.map((r) => [r.id, r.author, r.text])).toEqual([
      [1, "A", "one"],
      [2, "A", "two!"],
      [3, "B", "three!"],
    ]);
    expect(back[0]).toBe(now[0]);
  });

  it("undoing a remove puts the row back at its index", () => {
    const before = rows();
    const d = diff(before, [before[0], before[2]]);
    expect(undo([before[0], before[2]], d).map((r) => r.id)).toEqual([1, 2, 3]);
  });

  it("redoing a split puts the pieces back where they were", () => {
    const before = rows();
    const pieces = [
      { id: 4, author: "A", text: "t" },
      { id: 5, author: "A", text: "wo" },
    ];
    const after = [before[0], ...pieces, before[2]];
    const d = diff(before, after);
    const undone = undo(after, d);
    expect(undone.map((r) => r.id)).toEqual([1, 2, 3]);
    expect(redo(undone, d).map((r) => r.id)).toEqual([1, 4, 5, 3]);
  });

  it("caps the stack and clears redo on push", () => {
    const h = new History<R, null>();
    const step = (label: string) => ({
      label,
      before: new Map(),
      after: new Map(),
      at: new Map(),
      extra: [null, null] as [null, null],
    });
    for (let i = 0; i < 101; i++) h.push(step(String(i)));
    expect(h.undo()?.label).toBe("100");
    expect(h.canRedo).toBe(true);
    h.push(step("new"));
    expect(h.canRedo).toBe(false);
    let n = 0;
    while (h.undo()) n++;
    expect(n).toBe(100);
  });
});
