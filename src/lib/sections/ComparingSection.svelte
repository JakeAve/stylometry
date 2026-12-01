<script lang="ts">
  import ConsensusTree from "../charts/ConsensusTree.svelte";
  import RollingStrips from "../charts/RollingStrips.svelte";
  import ScatterMap from "../charts/ScatterMap.svelte";
  import SeparatingWords from "../charts/SeparatingWords.svelte";
  import type { ProjectState } from "../project.svelte";
  import ChartCard from "../ui/ChartCard.svelte";

  let { p }: { p: ProjectState } = $props();
</script>

<section id="comparing" aria-labelledby="comparing-title">
  <h2 id="comparing-title">Comparing texts</h2>
  <p class="hint">How the texts and their groups differ from each other.</p>
  {#if p.candidates && p.model && p.tested.length}
    <div class="pair">
      <ScatterMap
        kind="pca"
        vocab={p.candidates.vocab}
        model={p.model}
        known={p.candidates.texts}
        tested={p.tested}
        colorOf={p.colorOf}
      />
      {#if p.model.authors.length > 2}
        <ScatterMap
          model={p.model}
          known={p.candidates.texts}
          tested={p.tested}
          colorOf={p.colorOf}
        />
      {:else}
        <ChartCard
          id="lda-map-title"
          title="How the authors separate"
          missing="Needs a third author with two or more ticked texts to draw the author map."
        />
      {/if}
    </div>
    <SeparatingWords
      model={p.model}
      vocab={p.candidates.vocab}
      known={p.candidates.texts}
      tested={p.tested}
      colorOf={p.colorOf}
    />
    <RollingStrips
      model={p.model}
      vocab={p.candidates.vocab}
      tested={p.tested}
      colorOf={p.colorOf}
    />
    <ConsensusTree known={p.enough} tested={p.tested} colorOf={p.colorOf} />
  {:else if p.missingForComparison}
    <p class="hint">{p.missingForComparison}</p>
  {:else}
    <p class="hint">Needs a ticked text with no author, of 100 words or more, to place among them.</p>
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
