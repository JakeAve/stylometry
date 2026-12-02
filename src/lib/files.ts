export type Collected = { path: string; text?: string; skipped?: string };

type Found = { path: string; file?: File; skipped?: string };

const hidden = (name: string) => name.startsWith(".");

async function walk(entry: FileSystemEntry, out: Found[]): Promise<void> {
  if (hidden(entry.name)) return;
  const path = entry.fullPath.replace(/^\//, "");
  try {
    if (entry.isFile) {
      const file = await new Promise<File>((ok, fail) =>
        (entry as FileSystemFileEntry).file(ok, fail),
      );
      out.push({ path, file });
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      // readEntries hands back a batch at a time (100 in Chrome) until it returns none.
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((ok, fail) =>
          reader.readEntries(ok, fail),
        );
        if (!batch.length) break;
        for (const e of batch) await walk(e, out);
      }
    }
  } catch {
    out.push({ path, skipped: "Couldn't open this" });
  }
}

async function decode(file: File): Promise<string> {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

// A second file at a path already taken (two dropped folders of one name) becomes "01 (2).txt".
export function uniquePath(path: string, taken: Set<string>): string {
  let out = path;
  for (let n = 2; taken.has(out); n++) out = path.replace(/(\.[^./]+)?$/, ` (${n})$1`);
  taken.add(out);
  return out;
}

// Flattens a drop or a picker's files into readable texts with their paths in the drop.
export async function collectFiles(
  from: DataTransfer | FileList | File[],
  onProgress?: (done: number, total: number) => void,
): Promise<Collected[]> {
  const found: Found[] = [];
  if ("items" in from) {
    // A DataTransfer empties once the event returns, so take every entry before the first await.
    const taken = Array.from(from.items, (item) => item.webkitGetAsEntry() ?? item.getAsFile());
    for (const t of taken) {
      if (t instanceof File) {
        if (!hidden(t.name)) found.push({ path: t.name, file: t });
      } else if (t) await walk(t, found);
    }
  } else {
    for (const f of Array.from(from)) {
      const path = f.webkitRelativePath || f.name;
      if (!path.split("/").some(hidden)) found.push({ path, file: f });
    }
  }

  const out: Collected[] = [];
  const taken = new Set<string>();
  for (const [i, f] of found.entries()) {
    f.path = uniquePath(f.path, taken);
    const ext = f.path.match(/\.([^./]+)$/)?.[1].toLowerCase();
    if (!f.file) out.push({ path: f.path, skipped: f.skipped });
    else if (ext === "txt" || ext === "md") out.push({ path: f.path, text: await decode(f.file) });
    else
      out.push({
        path: f.path,
        skipped: ext ? `Can't read .${ext} files yet` : "Can't read files without an extension",
      });
    if ((i + 1) % 20 === 0 || i + 1 === found.length) onProgress?.(i + 1, found.length);
  }
  return out;
}
