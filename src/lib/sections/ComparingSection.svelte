<script lang="ts">
  import Attribution from "../Attribution.svelte";
  import type { ProjectState } from "../project.svelte";

  let { p }: { p: ProjectState } = $props();
</script>

<section id="comparing" aria-labelledby="comparing-title">
  <h2 id="comparing-title">Comparing texts</h2>
  <p class="hint">How the texts and their groups differ from each other.</p>
  {#if p.candidates && p.model && p.loo && p.disputed.length}
    <Attribution
      part="comparing"
      candidates={p.candidates}
      model={p.model}
      loo={p.loo}
      known={p.enough}
      texts={p.disputed.map((e) => ({
        id: e.id,
        label: e.name,
        slot: p.slotOf(`s:${e.id}`),
        text: e.text,
      }))}
      authorSlot={(a) => p.slotOf(`a:${a}`)}
    />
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
</style>
