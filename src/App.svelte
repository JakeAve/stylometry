<script lang="ts">
  import ProjectPage from "./lib/sections/ProjectPage.svelte";
  import ProjectsPage from "./lib/sections/ProjectsPage.svelte";

  // `?p=<key>` opens a project, `?new` makes one (rewritten to its `?p=` without a history entry),
  // and no parameter lists the saved projects.
  const url = new URL(location.href);
  let key = url.searchParams.get("p");
  const asked = !!key;
  if (!key && url.searchParams.has("new")) {
    key = crypto.randomUUID().slice(0, 8);
    url.search = new URLSearchParams({ p: key }).toString();
    history.replaceState(null, "", url);
  }
</script>

{#if key}
  <ProjectPage {key} {asked} />
{:else}
  <ProjectsPage />
{/if}
