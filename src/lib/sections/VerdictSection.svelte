<script lang="ts">
  import StripPlot from "../charts/StripPlot.svelte";
  import TrackRecord from "../charts/TrackRecord.svelte";
  import Verdict from "../charts/Verdict.svelte";
  import type { ProjectState } from "../project.svelte";
  import ChartCard from "../ui/ChartCard.svelte";
  import ProvisionalNotice from "./ProvisionalNotice.svelte";

  let { p }: { p: ProjectState } = $props();
</script>

<section id="verdict" aria-labelledby="verdict-section-title">
  <h2 id="verdict-section-title">Verdict</h2>
  <p class="hint">Who each text with no author sits with, and how far to trust it.</p>
  {#if !p.disputed.length}
    <p class="hint">
      Shows when a ticked text of 100 words or more has no author: leave its author blank to see who
      it sits with.
    </p>
  {:else if p.model.authors.length < 2}
    <p class="hint">Needs a ticked text by each of two authors to say who a text sits with.</p>
  {:else}
    <ProvisionalNotice {p} />
    <Verdict
      model={p.model}
      vocab={p.candidates.vocab}
      tested={p.tested}
      loo={p.loo}
      thin={p.thin}
    />
    <StripPlot
      model={p.model}
      known={p.candidates.texts}
      tested={p.tested}
      loo={p.loo === "pending" ? null : p.loo}
      colorOf={p.colorOf}
      thin={p.thin}
    />
    {#if p.enough.length >= 2}
      <TrackRecord
        known={p.enough}
        current={p.baseline === "batch" ? p.candidates.vocab.length : null}
        authors={p.enough.length}
      />
    {:else}
      <ChartCard
        id="curve-title"
        title="Track record by vocabulary size"
        missing="Needs two authors with two or more ticked texts each to test how often held-out texts go back."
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
</style>
