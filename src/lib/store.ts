import type { Entry } from "./entries";

// Projects autosave to IndexedDB, one record per project, keyed by the `?p=` URL parameter.

export type StoredSample = {
  id: number;
  name: string;
  author: string;
  text: string;
  on: boolean;
};

export type Project = {
  key: string;
  name: string;
  updated: number;
  selId: number;
  samples: StoredSample[];
  // null: the radar follows defaultKeys; an array: the user's selection after their first edit.
  radar: Entry[] | null;
  hidden: string[];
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

export const deleteProject = (key: string) => run("readwrite", (s) => s.delete(key));

export type ProjectSummary = { key: string; name: string; updated: number; count: number };

// Newest first.
// ponytail: getAll reads every project's texts to list them; keep a summary store if it gets slow.
export const listProjects = async (): Promise<ProjectSummary[]> =>
  (await run<Project[]>("readonly", (s) => s.getAll()))
    .map(({ key, name, updated, samples }) => ({ key, name, updated, count: samples.length }))
    .sort((a, b) => b.updated - a.updated);

// The project to open: the `?p=` key, a fresh key for `?new`, else the newest saved project. The
// URL is rewritten to `?p=<key>` without a history entry. `asked` is whether the URL named the key,
// so a key with no saved project can be reported.
export async function projectKey(): Promise<{ key: string; asked: boolean }> {
  const url = new URL(location.href);
  const asked = url.searchParams.get("p");
  if (asked) return { key: asked, asked: true };
  const fresh = url.searchParams.has("new");
  const key = (!fresh && (await listProjects())[0]?.key) || crypto.randomUUID().slice(0, 8);
  url.search = new URLSearchParams({ p: key }).toString();
  history.replaceState(null, "", url);
  return { key, asked: false };
}

// The next free sample id; ids must not collide with restored ones.
export const nextIdAfter = (samples: { id: number }[]) =>
  samples.reduce((max, s) => Math.max(max, s.id), 0) + 1;
