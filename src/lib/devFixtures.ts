import { deleteProject, getProject, putProject, type Project } from "./store";

// Dev only (see fixturesPlugin in vite.config.ts). Projects in .claude/plans/dev-fixtures/projects
// are put into this port's IndexedDB at start-up and deleted again when the dev server goes away.
const URL = "/__fixtures__/projects";

export async function seedFixtures(): Promise<void> {
  const projects: Project[] = await fetch(URL).then((r) => r.json());
  const seeded: string[] = [];
  for (const p of projects) {
    if (await getProject(p.key)) continue; // keep this session's edits across reloads
    await putProject(p);
    seeded.push(p.key);
  }
  // ponytail: a tab closed before the server stops keeps its seeded copies; they are reused next time.
  import.meta.hot?.on("vite:ws:disconnect", async () => {
    await new Promise((r) => setTimeout(r, 5000)); // a config restart reconnects; a stop does not
    if (
      await fetch(URL).then(
        () => true,
        () => false,
      )
    )
      return;
    for (const p of projects) await deleteProject(p.key);
  });
}
