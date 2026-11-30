// Projects autosave to IndexedDB, one record per project, keyed by the `?p=` URL parameter.

export type StoredSample = {
  id: number;
  name: string;
  author: string;
  text: string;
  on: boolean;
  slot: number;
  hidden: boolean;
};

export type Project = {
  key: string;
  name: string;
  updated: number;
  selId: number;
  samples: StoredSample[];
};

const STORE = "projects";

let db: Promise<IDBDatabase> | undefined;
function open(): Promise<IDBDatabase> {
  db ??= new Promise((resolve, reject) => {
    const req = indexedDB.open("stylometry", 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "key" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return db;
}

async function run<T>(
  mode: IDBTransactionMode,
  op: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const store = (await open()).transaction(STORE, mode).objectStore(STORE);
  return new Promise((resolve, reject) => {
    const req = op(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export const getProject = (key: string) => run<Project | undefined>("readonly", (s) => s.get(key));

export const putProject = (p: Project) => run("readwrite", (s) => s.put(p));

// The project key in the URL, adding a new one (without a history entry) when there is none.
// `asked` is whether the URL named a key, so a key with no saved project can be reported.
export function projectKey(): { key: string; asked: boolean } {
  const url = new URL(location.href);
  const asked = url.searchParams.get("p");
  if (asked) return { key: asked, asked: true };
  const key = crypto.randomUUID().slice(0, 8);
  url.searchParams.set("p", key);
  history.replaceState(null, "", url);
  return { key, asked: false };
}

// The next free sample id; ids must not collide with restored ones.
export const nextIdAfter = (samples: { id: number }[]) =>
  samples.reduce((max, s) => Math.max(max, s.id), 0) + 1;
