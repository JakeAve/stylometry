<script lang="ts">
  import Swatch from "./Swatch.svelte";

  // A swatch that opens a palette of the series colours. A colour another item holds is dimmed;
  // picking it asks first, since that item loses its colour.
  let {
    color,
    label,
    current,
    holders,
    picked,
    onpick,
    onreset,
  }: {
    color: string;
    label: string;
    // The series this item shows now (-1: none).
    current: number;
    // Who holds each series, one entry per colour.
    holders: (string | undefined)[];
    // Whether this item's colour was picked rather than assigned.
    picked: boolean;
    // A series, -1 for no colour, null for automatic.
    onpick: (i: number | null) => void;
    // Puts every item back on automatic; shown when given.
    onreset?: () => void;
  } = $props();

  const id = $props.id();
  let pop = $state<HTMLElement>();
  // A colour held by someone else, waiting for "Take it".
  let asking = $state<number | null>(null);
  const pick = (i: number | null) => {
    onpick(i);
    pop?.hidePopover();
  };
</script>

<button
  type="button"
  class="open"
  popovertarget="{id}-pop"
  aria-label="Colour for {label}"
  style:anchor-name="--{id}"
  onclick={(ev) => ev.stopPropagation()}
>
  <Swatch {color} />
</button>
<!-- Clicks inside stay here, not on a row that toggles when clicked. -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<div
  bind:this={pop}
  onclick={(ev) => ev.stopPropagation()}
  ontoggle={() => (asking = null)}
  id="{id}-pop"
  popover
  class="pop"
  style:position-anchor="--{id}"
  role="dialog"
  tabindex="-1"
  aria-label="Colour for {label}"
>
  <div class="grid">
    {#each holders as holder, i (i)}
      {@const other = holder !== undefined && i !== current ? holder : undefined}
      <button
        type="button"
        class="chip"
        class:on={i === current}
        class:held={other}
        class:asking={asking === i}
        aria-pressed={i === current}
        aria-label={other ? `Colour ${i + 1}, ${other}'s` : `Colour ${i + 1}`}
        title={other ? `${other} has this colour` : undefined}
        style:--c="var(--series-{i + 1})"
        onclick={() => (other ? (asking = i) : i !== current && pick(i))}
      ></button>
    {/each}
  </div>
  {#if asking !== null}
    <p class="ask">
      {holders[asking]} has this colour. Remove {holders[asking]}'s colour and give it to {label}?
    </p>
    <div class="row">
      <button type="button" onclick={() => pick(asking)}>Take it</button>
      <button type="button" class="quiet" onclick={() => (asking = null)}>Cancel</button>
    </div>
  {:else}
    <div class="row">
      {#if current >= 0}
        <button type="button" class="quiet" onclick={() => pick(-1)}>No colour</button>
      {/if}
      {#if picked}
        <button type="button" class="quiet" onclick={() => pick(null)}>Automatic</button>
      {/if}
    </div>
    {#if onreset}
      <button
        type="button"
        class="quiet"
        onclick={() => {
          onreset();
          pop?.hidePopover();
        }}>Every author automatic</button
      >
    {/if}
    <p class="hint">Automatic colours go to the authors with the most words.</p>
  {/if}
</div>

<style>
  .open {
    display: inline-flex;
    padding: var(--space-1);
    border: none;
    background: none;
    border-radius: 50%;
    cursor: pointer;
  }

  .pop {
    position: fixed;
    inset: auto;
    top: anchor(bottom);
    left: anchor(left);
    position-try-fallbacks: flip-block;
    margin: var(--space-1) 0 0;
    padding: var(--space-3);
    width: max-content;
    max-width: 16rem;
    background: var(--color-surface);
    color: var(--color-text);
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-2);
    font-family: var(--font-sans);
    font-size: var(--text-sm);
    font-weight: normal;
  }

  .pop:popover-open {
    display: grid;
    gap: var(--space-2);
    justify-items: start;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(5, var(--space-5));
    gap: var(--space-2);
  }

  .row {
    display: flex;
    gap: var(--space-2);
  }

  .row:empty {
    display: none;
  }

  .chip {
    width: var(--space-5);
    height: var(--space-5);
    padding: 0;
    border-radius: 50%;
    border: var(--border-width) solid transparent;
    background: var(--c);
    cursor: pointer;
  }

  .chip.held {
    opacity: var(--dim-opacity);
  }

  .chip.on,
  .chip.asking {
    opacity: 1;
    outline: var(--chart-stroke) solid var(--color-text);
    outline-offset: var(--border-width);
  }

  .ask,
  .hint {
    margin: 0;
    max-width: 14rem;
  }
</style>
