<script lang="ts">
  import { readImport } from "../bundle";
  import Notice from "../ui/Notice.svelte";
  import {
    deleteProject,
    getProject,
    listProjects,
    putProject,
    type ProjectSummary,
  } from "../store";

  let projects = $state<ProjectSummary[] | null>(null);
  const refresh = async () => (projects = await listProjects());
  void refresh();

  async function remove(p: ProjectSummary) {
    if (!confirm(`Delete "${p.name}" and its ${p.count} texts? This can't be undone.`)) return;
    await deleteProject(p.key);
    await refresh();
  }

  let problem = $state("");

  async function importFile(file: File) {
    problem = "";
    try {
      const p = await readImport(file);
      const old = await getProject(p.key);
      if (old) {
        if (
          !confirm(
            `Replace "${old.name}" (${old.samples.length} texts, last changed ${when(old.updated)}) with the imported "${p.name}" (${p.samples.length} texts)? This can't be undone.`,
          )
        )
          return;
        const done = await navigator.locks.request(
          "project:" + p.key,
          { ifAvailable: true },
          async (lock) => {
            if (!lock) return false;
            await putProject(p);
            await getProject(p.key);
            return true;
          },
        );
        if (!done) {
          problem = `${p.name} is open in another tab. Close it, then import again.`;
          return;
        }
      } else {
        await putProject(p);
        await getProject(p.key);
      }
      location.href = "?p=" + p.key;
    } catch (e) {
      problem = e instanceof Error ? e.message : String(e);
    }
  }

  const when = (t: number) =>
    new Date(t).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
</script>

<svelte:head><title>Stylometry</title></svelte:head>

<main class="frame">
  <header>
    <h1>Stylometry</h1>
    <p class="lede">
      Paste texts to see how each one writes against writing in general, how they differ from each
      other, and who a text with no author sits with. Everything runs in this page and nothing
      leaves your computer; projects are saved in this browser.
    </p>
  </header>

  <section aria-labelledby="projects-title">
    <div class="head">
      <h2 id="projects-title">Projects</h2>
      <div class="actions">
        <label class="button">
          Import
          <input
            type="file"
            accept=".zip,.json,application/zip,application/json"
            onchange={async (ev) => {
              const input = ev.currentTarget;
              const file = input.files?.[0];
              input.value = "";
              if (file) await importFile(file);
            }}
          />
        </label>
        <a class="button" href="?new">+ New project</a>
      </div>
    </div>
    {#if problem}<Notice warning>{problem}</Notice>{/if}
    {#if projects?.length}
      <div class="scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Texts</th>
              <th scope="col">Last changed</th>
              <td></td>
            </tr>
          </thead>
          <tbody>
            {#each projects as p (p.key)}
              <tr>
                <th scope="row"><a href="?p={p.key}">{p.name}</a></th>
                <td>{p.count.toLocaleString()}</td>
                <td>{when(p.updated)}</td>
                <td>
                  <button type="button" class="quiet" onclick={() => remove(p)}>Delete</button>
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {:else if projects}
      <p class="hint">Nothing saved yet. Start a new project and paste a text.</p>
    {/if}
  </section>
</main>

<style>
  header,
  section {
    display: grid;
    gap: var(--space-3);
  }

  .lede {
    max-width: var(--measure);
    color: var(--color-text-muted);
  }

  .head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-3);
  }

  .actions {
    display: flex;
    gap: var(--space-2);
  }

  label.button {
    padding: var(--space-1) var(--space-3);
    font-size: var(--text-sm);
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    cursor: pointer;
  }

  label.button:focus-within {
    outline: var(--chart-stroke) solid var(--color-accent);
  }

  label.button input {
    position: absolute;
    opacity: 0;
    width: var(--border-width);
    height: var(--border-width);
  }

  td {
    font-family: inherit;
  }

  td:last-child {
    width: 1%;
  }

  th a {
    color: var(--color-text);
  }
</style>
