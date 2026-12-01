<script lang="ts">
  import Attribution from "../Attribution.svelte";
  import type { ProjectState } from "../project.svelte";

  let { p }: { p: ProjectState } = $props();
</script>

<section id="verdict" aria-labelledby="verdict-section-title">
  <h2 id="verdict-section-title">Verdict</h2>
  <p class="hint">Who each text with no author sits with, and how far to trust it.</p>
  {#if p.candidates && p.model && p.loo && p.disputed.length}
    <Attribution
      part="verdict"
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
