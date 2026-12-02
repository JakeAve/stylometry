<script lang="ts">
  // An on/off switch. "mixed" (some children on) draws half way and says "some"; a click turns
  // everything on.
  let {
    checked,
    label,
    onchange,
  }: { checked: boolean | "mixed"; label: string; onchange: (on: boolean) => void } = $props();
</script>

<span class="wrap">
  {#if checked === "mixed"}<span class="some" aria-hidden="true">some</span>{/if}
  <button
    type="button"
    role="switch"
    class="switch"
    class:on={checked === true}
    class:mixed={checked === "mixed"}
    aria-checked={checked === true}
    aria-label={checked === "mixed" ? `${label} (some)` : label}
    onclick={(ev) => {
      ev.stopPropagation();
      onchange(checked !== true);
    }}
  ></button>
</span>

<style>
  .wrap {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
  }

  .some {
    font-size: var(--text-xs);
    color: var(--color-text-muted);
  }

  .switch {
    position: relative;
    flex: none;
    inline-size: 1.875rem;
    block-size: 1.125rem;
    padding: 0;
    border: none;
    border-radius: var(--radius-lg);
    background: color-mix(in oklab, var(--color-text-muted) 45%, transparent);
    transition: background var(--duration-fast) var(--ease-out);
  }

  .switch::after {
    content: "";
    position: absolute;
    inset-block-start: 0.125rem;
    inset-inline-start: 0.125rem;
    inline-size: 0.875rem;
    block-size: 0.875rem;
    border-radius: 50%;
    background: var(--color-surface);
    box-shadow: var(--shadow-1);
    transition: translate var(--duration-fast) var(--ease-out);
  }

  .on {
    background: var(--color-accent);
  }

  .on::after {
    translate: 0.75rem 0;
  }

  .mixed {
    background: linear-gradient(
      90deg,
      var(--color-accent) 50%,
      color-mix(in oklab, var(--color-text-muted) 45%, transparent) 50%
    );
  }

  .mixed::after {
    translate: 0.375rem 0;
  }

  @media (prefers-reduced-motion: reduce) {
    .switch,
    .switch::after {
      transition: none;
    }
  }
</style>
