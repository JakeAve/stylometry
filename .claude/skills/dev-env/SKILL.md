---
name: dev-env
description: Use when you need to run the stylometry app locally to see or test a change (start a dev server, preview a worktree, check something in the browser), or when shutting one down. Default: leave it running after a change so the developer can review. Covers worktree setup, the launch.json entry and port, seeding saved projects from fixtures, and teardown.
---

# Local dev environment

Projects autosave to IndexedDB, which is per origin, so every port has its own set.
Never build up projects by hand in a port's DB. Keep them as **fixtures** (JSON
files, untracked) and let the dev server seed them on start and remove them on stop.

## Start

1. One worktree per unit of work (`.worktrees/<slug>`). A fresh one has no
   `node_modules`: from it, `PATH=<main checkout>/node_modules/.bin:$PATH vp install`.
   `vp` is not on the global PATH, so prefix later commands with `PATH=$PWD/node_modules/.bin:$PATH`.
2. Add an entry to the main checkout's untracked `.claude/launch.json`: own `name`, a free
   port in 5180–5199 (`--strictPort`), and `cwd` set to the worktree:
   `{"name":"<slug>","runtimeExecutable":"npm","runtimeArgs":["run","dev","--","--port","<port>","--strictPort"],"cwd":"<abs worktree path>","port":<port>}`
3. `preview_start` that name. Never start dev servers from Bash.
4. On load, the page puts every fixture project that is not already in this port's DB
   (`src/lib/devFixtures.ts`, fed by the plugin in `vite.config.ts`). No fixtures is fine.

## Keep it up

After a code change, leave the dev server running and tell the developer the URL so they can
review. Never stop it at the end of a turn, after verifying, or on your own idea of
"done". Stop it only when the PR is finished (merged, or they say to tear down), or
when they ask.

## Stop

1. Stop the preview server with the app tab **still open**. The tab deletes the seeded
   projects about 5 seconds later; if the tab was closed first they stay and are reused.
2. Delete the worktree's `launch.json` entry, then prune the worktree.

Edits made to a fixture project die with the server. To keep them, export first.

## Fixtures

Files are `<key>.json` (one `Project`, see `src/lib/store.ts`) in
`.claude/plans/dev-fixtures/projects/` of the **main checkout**: gitignored, shared by all
worktrees, and yours alone. Nobody's set is identical; pass files around any way you like.
To add one, drop the file in. To export what is in a port's DB, run in that page's console and
move the downloads into the folder:

```js
const db = await new Promise((r) => {
  const q = indexedDB.open("stylometry");
  q.onsuccess = () => r(q.result);
});
const all = await new Promise((r) => {
  const q = db.transaction("projects").objectStore("projects").getAll();
  q.onsuccess = () => r(q.result);
});
for (const p of all) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(p)]));
  a.download = p.key + ".json";
  a.click();
}
```
