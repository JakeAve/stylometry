// A work is one source; texts named "wizard 01", "wizard 02" come from the work "wizard".
const stem = (name: string) => name.replace(/[\s_-]*\d+$/, "");

// Each name's work: its trailing number stripped when another name shares that stem.
export function worksOf(names: string[]): string[] {
  const n = new Map<string, number>();
  for (const name of names) {
    const s = stem(name);
    if (s && s !== name) n.set(s, (n.get(s) ?? 0) + 1);
  }
  return names.map((name) => {
    const s = stem(name);
    return s && s !== name && n.get(s)! > 1 ? s : name;
  });
}

// Author › work › rows, in order of first appearance, with no author ("") last.
export function groupRows<R extends { author: string; work: string }>(
  rows: R[],
): { author: string; works: { work: string; rows: R[] }[] }[] {
  const by = new Map<string, Map<string, R[]>>();
  for (const r of rows) {
    let works = by.get(r.author);
    if (!works) by.set(r.author, (works = new Map()));
    const list = works.get(r.work);
    if (list) list.push(r);
    else works.set(r.work, [r]);
  }
  const out = [...by].map(([author, works]) => ({
    author,
    works: [...works].map(([work, rows]) => ({ work, rows })),
  }));
  return [...out.filter((g) => g.author), ...out.filter((g) => !g.author)];
}
