<script lang="ts">
  import Distances from "../charts/Distances.svelte";
  import ConsensusTree from "../charts/ConsensusTree.svelte";
  import RollingStrips from "../charts/RollingStrips.svelte";
  import ScatterMap from "../charts/ScatterMap.svelte";
  import SeparatingWords from "../charts/SeparatingWords.svelte";
  import type { ProjectState } from "../project.svelte";
  import ChartCard from "../ui/ChartCard.svelte";
  import ProvisionalNotice from "./ProvisionalNotice.svelte";

  let { p }: { p: ProjectState } = $props();
</script>

<section id="comparing" aria-labelledby="comparing-title">
  <h2 id="comparing-title">Comparing texts</h2>
  <p class="hint">How the texts and their groups differ from each other.</p>
  {#if p.textCount < 2}
    <p class="hint">Needs a second ticked text to compare them.</p>
  {:else}
    {@const known = p.candidates.texts}
    {@const twoAuthors = p.model.authors.length >= 2}
    <ProvisionalNotice {p} />
    <Distances model={p.model} {known} tested={p.tested} colorOf={p.colorOf} thin={p.thin} />
    <div class="pair">
      {#if p.textCount >= 3}
        <ScatterMap
          kind="pca"
          vocab={p.candidates.vocab}
          model={p.model}
          {known}
          tested={p.tested}
          colorOf={p.colorOf}
          thin={p.thin}
          inline={!p.big}
        />
      {:else}
        <ChartCard
          id="pca-map-title"
          title="How the texts cluster"
          missing="Needs a third text to show how they cluster."
        />
      {/if}
      {#if p.enough.length >= 2}
        <ScatterMap
          model={p.model}
          {known}
          tested={p.tested}
          colorOf={p.colorOf}
          thin={p.thin}
          inline={!p.big}
        />
      {:else}
        <ChartCard
          id="lda-map-title"
          title="How the authors separate"
          missing="Needs two authors with two or more ticked texts each to draw the author map."
        />
      {/if}
    </div>
    {#if twoAuthors}
      <SeparatingWords
        model={p.model}
        vocab={p.candidates.vocab}
        {known}
        tested={p.tested}
        colorOf={p.colorOf}
        thin={p.thin}
      />
      <RollingStrips
        model={p.model}
        vocab={p.candidates.vocab}
        tested={p.tested}
        colorOf={p.colorOf}
        thin={p.thin}
      />
    {:else}
      <ChartCard
        id="markers-title"
        title="Words that separate the authors"
        missing="Needs texts by two authors to find the words that separate them."
      />
      <ChartCard
        id="rolling-title"
        title="Along each text"
        missing="Needs texts by two authors to follow a text with no author along them."
      />
    {/if}
    {#if p.textCount >= 3}
      <ConsensusTree
        known={p.ready}
        tested={p.tested}
        colorOf={p.colorOf}
        baseline={p.baseline}
        thin={p.thin}
        inline={!p.big}
      />
    {:else}
      <ChartCard
        id="tree-title"
        title="Which texts group together"
        missing="Needs a third text to group them."
      />
    {/if}
  {/if}
</section>

<style>
  section {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-5);
  }

  .pair {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-items: start;
    gap: var(--space-5);
  }

  @media (min-width: 64rem) {
    .pair {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
