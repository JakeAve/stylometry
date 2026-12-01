<script lang="ts">
  import { ProjectState } from "../project.svelte";
  import SampleDrawer from "../texts/SampleDrawer.svelte";
  import ComparingSection from "./ComparingSection.svelte";
  import EachTextSection from "./EachTextSection.svelte";
  import ProjectHeader from "./ProjectHeader.svelte";
  import SectionNav from "./SectionNav.svelte";
  import TextsSection from "./TextsSection.svelte";
  import VerdictSection from "./VerdictSection.svelte";

  let { key, asked }: { key: string; asked: boolean } = $props();
  // The page mounts once per URL, so the key never changes under it.
  // svelte-ignore state_referenced_locally
  const p = new ProjectState(key, asked);

  // The sections mount after the browser looked for the URL's #fragment, so scroll to it once they exist.
  $effect(() => {
    if (p.loaded && p.charts && location.hash)
      document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
  });
</script>

<svelte:head>
  <title
    >{p.missing ? "Not found · " : p.loaded ? `${p.name.trim() || "Untitled"} · ` : ""}Stylometry</title
  >
</svelte:head>

{#if !p.loaded}
  <main class="frame"><p class="loading" role="status">Loading project…</p></main>
{:else if p.missing}
  <main class="frame not-found">
    <h1>Project not found</h1>
    <p>This project doesn't exist in this browser. It may have been deleted, or the link is wrong.</p>
    <p><a class="button" href={location.pathname}>◂ Back to projects</a></p>
  </main>
{:else}
  <ProjectHeader {p} />
  <SectionNav />
  <main class="frame">
    {#if p.taken}
      <p class="banner" role="status">
        This project is open in another tab, so changes here aren't saved.
        <button type="button" onclick={p.takeOver}>Edit here</button>
      </p>
    {/if}
    <TextsSection {p} />
    {#if p.charts}
      <EachTextSection {p} />
      <ComparingSection {p} />
      <VerdictSection {p} />
    {:else}
      <p class="loading" role="status">Loading charts…</p>
    {/if}
  </main>
  <SampleDrawer {p} />
{/if}

<style>
  .loading {
    color: var(--color-text-muted);
  }

  .not-found {
    display: grid;
    gap: var(--space-3);
    max-width: var(--measure);
  }

  .banner {
    max-width: var(--measure);
    padding: var(--space-2) var(--space-3);
    border: var(--border-width) solid var(--color-accent);
    border-radius: var(--radius-md);
  }

  .banner button {
    margin-left: var(--space-2);
  }

  /* Sticky nav and generous rhythm: each section's heading clears the nav when jumped to. */
  main :global(section[id]),
  main :global(h3[id]) {
    scroll-margin-top: var(--space-8);
  }
</style>
