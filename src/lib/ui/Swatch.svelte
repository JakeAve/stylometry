<script lang="ts">
  // A colour key for one series: filled in `color`, a hollow ring in ink for a text under test, or
  // a dashed ring for a series whose result is provisional.
  let {
    color,
    hollow = false,
    dashed = false,
  }: { color?: string; hollow?: boolean; dashed?: boolean } = $props();
</script>

<span class="swatch" class:hollow class:dashed style:--c={color ?? "var(--color-text-muted)"} aria-hidden="true"
></span>

<style>
  .swatch {
    display: inline-block;
    flex: none;
    width: var(--space-3);
    height: var(--space-3);
    border-radius: 50%;
    vertical-align: middle;
    background: var(--c);
  }

  .dashed {
    background: color-mix(in oklab, var(--c) 35%, transparent);
    border: var(--border-width) dashed var(--c);
  }

  .hollow {
    background: none;
    border: var(--chart-stroke) solid var(--color-text);
  }
</style>
