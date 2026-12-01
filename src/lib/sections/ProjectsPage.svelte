<script lang="ts">
  import { deleteProject, listProjects, type ProjectSummary } from "../store";

  let projects = $state<ProjectSummary[] | null>(null);
  const refresh = async () => (projects = await listProjects());
  void refresh();

  async function remove(p: ProjectSummary) {
    if (!confirm(`Delete "${p.name}" and its ${p.count} texts? This can't be undone.`)) return;
    await deleteProject(p.key);
    await refresh();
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
      <a class="button" href="?new">+ New project</a>
    </div>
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
