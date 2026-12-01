import { deleteProject, getProject, putProject, type Project } from "./store";

// Dev only (see fixturesPlugin in vite.config.ts). Projects in .claude/plans/dev-fixtures/projects
// are put into this port's IndexedDB at start-up and deleted again when the dev server goes away.
const FIXTURES_URL = "/__fixtures__/projects";
const SEEDED = "devFixtureKeys"; // keys we put, so cleanup never touches a project that was already here

const seededKeys = (): string[] => JSON.parse(localStorage.getItem(SEEDED) ?? "[]");

export async function seedFixtures(): Promise<void> {
  const projects: Project[] = await fetch(FIXTURES_URL).then((r) => r.json());
  const seeded = new Set(seededKeys());
  for (const p of projects) {
    if (await getProject(p.key)) continue; // keep this session's edits across reloads
    await putProject(p);
    seeded.add(p.key);
    localStorage.setItem(SEEDED, JSON.stringify([...seeded]));
  }
  // ponytail: a tab closed before the server stops keeps its seeded copies; they are reused next time.
  import.meta.hot?.on("vite:ws:disconnect", async () => {
    await new Promise((r) => setTimeout(r, 5000)); // a config restart reconnects; a stop does not
    if (
      await fetch(FIXTURES_URL).then(
        () => true,
        () => false,
      )
    )
      return;
    for (const key of seededKeys()) await deleteProject(key);
    localStorage.removeItem(SEEDED);
  });
}
