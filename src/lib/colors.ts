export const SERIES = 10;

// Which series each author takes (-1: grey). `authors` comes most words first. An author's pick
// (`picked`, -1 for no colour) wins. The rest keep the series of their rank when it is free, so a
// pick moves no one else; then they take what is left in rank order, then grey.
// `free` lists the series no author holds, for texts with no author that need a colour.
export function assignSeries(authors: string[], picked: Record<string, number>) {
  const byAuthor = new Map<string, number>();
  const taken = new Set<number>();
  for (const a of authors)
    if (picked[a] !== undefined) {
      byAuthor.set(a, picked[a]);
      taken.add(picked[a]);
    }
  authors.forEach((a, rank) => {
    if (!byAuthor.has(a) && rank < SERIES && !taken.has(rank)) {
      byAuthor.set(a, rank);
      taken.add(rank);
    }
  });
  const left = [...Array(SERIES).keys()].filter((i) => !taken.has(i));
  for (const a of authors) if (!byAuthor.has(a)) byAuthor.set(a, left.shift() ?? -1);
  return { byAuthor: new Map(authors.map((a) => [a, byAuthor.get(a)!])), free: left };
}

// Gives `author` series `i` (-1: no colour; null: back to automatic). `holder`, the author who
// had `i`, loses their colour.
export function pickSeries(
  picked: Record<string, number>,
  author: string,
  i: number | null,
  holder?: string,
) {
  const out = { ...picked };
  if (i === null) delete out[author];
  else out[author] = i;
  if (holder && holder !== author) out[holder] = -1;
  return out;
}
