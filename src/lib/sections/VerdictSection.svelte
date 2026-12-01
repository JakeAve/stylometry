<script lang="ts">
  import StripPlot from "../charts/StripPlot.svelte";
  import TrackRecord from "../charts/TrackRecord.svelte";
  import Verdict from "../charts/Verdict.svelte";
  import type { ProjectState } from "../project.svelte";

  let { p }: { p: ProjectState } = $props();
</script>

<section id="verdict" aria-labelledby="verdict-section-title">
  <h2 id="verdict-section-title">Verdict</h2>
  <p class="hint">Who each text with no author sits with, and how far to trust it.</p>
  {#if p.candidates && p.model && p.loo && p.tested.length}
    <Verdict model={p.model} vocab={p.candidates.vocab} tested={p.tested} loo={p.loo} />
    <StripPlot
      model={p.model}
      known={p.candidates.texts}
      tested={p.tested}
      loo={p.loo}
      colorOf={p.colorOf}
    />
    <TrackRecord
      known={p.enough}
      current={p.candidates.vocab.length}
      authors={p.model.authors.length}
    />
  {:else if !p.disputed.length}
    <p class="hint">
      Shows when a ticked text of 100 words or more has no author: leave its author blank to see who
      it sits with.
    </p>
  {:else}
    <p class="hint">{p.missingForComparison}</p>
  {/if}
</section>

<style>
  section {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-5);
  }
</style>
