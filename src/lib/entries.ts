// Which keys are on the radar and in which colour slot. A key is `s:<id>` for one sample or
// `a:<author>` for the mean of an author's ticked samples.

export const CAP = 10;

export type Entry = { key: string; slot: number };

export type Candidate = { id: number; author: string; on: boolean; words: number };

// Ticked sample ids per named author, in table order.
export function authorTexts(samples: Candidate[]): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const s of samples) {
    if (!s.on || !s.author) continue;
    out.set(s.author, [...(out.get(s.author) ?? []), s.id]);
  }
  return out;
}

const pooled = (ids: number[], samples: Candidate[]) =>
  samples.reduce((n, s) => (ids.includes(s.id) ? n + s.words : n), 0);

const longEnough = (s: Candidate | undefined, minWords: number) =>
  !!s && s.on && s.words >= minWords;

export function defaultKeys(samples: Candidate[], minWords: number): string[] {
  const keys = samples.filter((s) => !s.author && longEnough(s, minWords)).map((s) => `s:${s.id}`);
  for (const [author, ids] of authorTexts(samples)) {
    if (ids.length >= 2) {
      if (pooled(ids, samples) >= minWords) keys.push(`a:${author}`);
    } else if (
      longEnough(
        samples.find((s) => s.id === ids[0]),
        minWords,
      )
    )
      keys.push(`s:${ids[0]}`);
  }
  return keys.slice(0, CAP);
}

export function liveKeys(keys: string[], samples: Candidate[], minWords: number): string[] {
  const authors = authorTexts(samples);
  return keys.filter((k) => {
    if (k.startsWith("s:"))
      return longEnough(
        samples.find((s) => `s:${s.id}` === k),
        minWords,
      );
    const ids = authors.get(k.slice(2)) ?? [];
    return ids.length >= 2 && pooled(ids, samples) >= minWords;
  });
}

export function assignSlots(keys: string[], previous: Entry[]): Entry[] {
  const kept = new Map(previous.filter((e) => keys.includes(e.key)).map((e) => [e.key, e.slot]));
  const used = new Set(kept.values());
  return keys.map((key) => {
    let slot = kept.get(key);
    if (slot === undefined) {
      slot = 1;
      while (used.has(slot)) slot++;
      used.add(slot);
    }
    return { key, slot };
  });
}
