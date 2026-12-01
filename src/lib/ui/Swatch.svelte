<script lang="ts">
  // A colour key for one series: filled in `color`, or a hollow ring in ink for a text under test.
  let { color, hollow = false }: { color?: string; hollow?: boolean } = $props();
</script>

<span class="swatch" class:hollow style:--c={color ?? "var(--color-text-muted)"} aria-hidden="true"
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

  .hollow {
    background: none;
    border: var(--chart-stroke) solid var(--color-text);
  }
</style>
