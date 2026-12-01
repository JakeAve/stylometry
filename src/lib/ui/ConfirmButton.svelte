<script lang="ts">
  import { tick } from "svelte";

  // A destructive button that asks on the page before acting: the first click turns it into
  // `confirm` with Cancel beside it. Esc, Cancel or moving focus away backs out. One button
  // changes in place, so focus never drops when it arms.
  let {
    label,
    confirm,
    name,
    onconfirm,
  }: { label: string; confirm: string; name: string; onconfirm: () => void } = $props();

  let armed = $state(false);
  let button = $state<HTMLButtonElement>();

  const disarm = async (refocus = false) => {
    armed = false;
    if (refocus) {
      await tick();
      button?.focus();
    }
  };
  const onkeydown = (ev: KeyboardEvent) => {
    if (!armed || ev.key !== "Escape") return;
    ev.preventDefault(); // so the drawer stays open
    void disarm(true);
  };
</script>

<span
  class="confirm"
  role="group"
  onfocusout={(ev) => {
    if (!ev.currentTarget.contains(ev.relatedTarget as Node | null)) void disarm();
  }}
>
  <button
    type="button"
    class={armed ? "danger" : "quiet"}
    bind:this={button}
    aria-label={armed ? `${confirm}: ${name}` : `${label} ${name}`}
    onclick={() => (armed ? onconfirm() : (armed = true))}
    {onkeydown}>{armed ? confirm : label}</button
  >
  {#if armed}
    <button type="button" class="quiet" onclick={() => disarm(true)} {onkeydown}>Cancel</button>
  {/if}
</span>

<style>
  .confirm {
    display: inline-flex;
    gap: var(--space-1);
  }

  .danger {
    color: var(--color-danger);
    border-color: var(--color-danger);
  }
</style>
