// Undo as per-id diffs: a step restores only the rows it changed, so edits made to other rows
// meanwhile survive it.

type Row = { id: number };

export type Step<T extends Row, X> = {
  label: string;
  before: Map<number, T | null>;
  after: Map<number, T | null>;
  // Positions of rows the step added (in `after`) or removed (in `before`).
  at: Map<number, number>;
  extra: [X, X];
};

const same = <T extends Row>(a: T, b: T) =>
  (Object.keys(a) as (keyof T)[]).every((k) => a[k] === b[k]);

export function diff<T extends Row>(
  before: T[],
  after: T[],
): Pick<Step<T, never>, "before" | "after" | "at"> {
  const was = new Map(before.map((r, i) => [r.id, { r, i }]));
  const now = new Map(after.map((r, i) => [r.id, { r, i }]));
  const b = new Map<number, T | null>();
  const a = new Map<number, T | null>();
  const at = new Map<number, number>();
  for (const [id, { r, i }] of was) {
    const n = now.get(id);
    if (!n) {
      b.set(id, r);
      a.set(id, null);
      at.set(id, i);
    } else if (!same(r, n.r)) {
      b.set(id, r);
      a.set(id, n.r);
    }
  }
  for (const [id, { r, i }] of now)
    if (!was.has(id)) {
      b.set(id, null);
      a.set(id, r);
      at.set(id, i);
    }
  return { before: b, after: a, at };
}

// Sets the given ids to `to` (null removes; a missing row returns at its position). A row present
// now takes only the fields that differ between `from` and `to`, keeping later edits to the rest.
// Every other row is returned as the same object.
export function apply<T extends Row>(
  rows: T[],
  to: Map<number, T | null>,
  at: Map<number, number>,
  from?: Map<number, T | null>,
): T[] {
  const out: T[] = [];
  for (const r of rows) {
    if (!to.has(r.id)) {
      out.push(r);
      continue;
    }
    const t = to.get(r.id);
    if (!t) continue;
    const f = from?.get(r.id);
    if (!f) {
      out.push(t);
      continue;
    }
    const patch = { ...r };
    for (const k of Object.keys(t) as (keyof T)[]) if (f[k] !== t[k]) patch[k] = t[k];
    out.push(patch);
  }
  const present = new Set(out.map((r) => r.id));
  const back = [...to]
    .filter((e): e is [number, T] => !!e[1] && !present.has(e[0]))
    .sort((x, y) => (at.get(x[0]) ?? Infinity) - (at.get(y[0]) ?? Infinity));
  for (const [id, r] of back) out.splice(Math.min(at.get(id) ?? out.length, out.length), 0, r);
  return out;
}

const CAP = 100;

export class History<T extends Row, X> {
  #done: Step<T, X>[] = [];
  #undone: Step<T, X>[] = [];

  push(step: Step<T, X>) {
    this.#done.push(step);
    if (this.#done.length > CAP) this.#done.shift();
    this.#undone = [];
  }

  undo() {
    const s = this.#done.pop();
    if (s) this.#undone.push(s);
    return s;
  }

  redo() {
    const s = this.#undone.pop();
    if (s) this.#done.push(s);
    return s;
  }

  get canUndo() {
    return this.#done.length > 0;
  }

  get canRedo() {
    return this.#undone.length > 0;
  }
}
