<script lang="ts">
  import type { ProjectState } from "../project.svelte";
  import Swatch from "../ui/Swatch.svelte";

  // While files are dragged over the page: a band per author labels them all, No author adds
  // them unlabelled, Set aside and the large zone open the review. The browser never opens a file.
  let { p }: { p: ProjectState } = $props();

  // dragenter/dragleave fire for every child crossed, so count them to know when the drag left.
  let depth = 0;
  let shown = $state(false);
  let count = $state(0);
  let over = $state<string | null>(null);

  const isFiles = (ev: DragEvent) => !!ev.dataTransfer?.types.includes("Files");
  const bandOf = (ev: DragEvent) =>
    (ev.target as Element).closest?.<HTMLElement>("[data-band]")?.dataset.band ?? "review";
  const close = () => {
    depth = 0;
    shown = false;
    over = null;
  };
  // A drag only shows its top-level items; a folder's files are counted once it's dropped.
  const files = $derived(
    count ? `${count.toLocaleString()} file${count === 1 ? "" : "s"}` : "these files",
  );
  const off = () => p.taken || !p.loaded;
  const texts = (a: string) => p.samples.filter((s) => s.author.trim() === a).length;
</script>

<svelte:window
  ondragenter={(ev) => {
    if (!isFiles(ev)) return;
    ev.preventDefault();
    depth++;
    if (shown || off()) return;
    const items = [...ev.dataTransfer!.items];
    // Folders (and files of no known type) report no type, and a zip holds an unknown number of files, so their count isn't known yet.
    count = items.every((i) => i.type && !i.type.includes("zip")) ? items.length : 0;
    shown = true;
  }}
  ondragover={(ev) => {
    if (!isFiles(ev)) return;
    ev.preventDefault();
    ev.dataTransfer!.dropEffect = off() ? "none" : "copy";
    const band = bandOf(ev);
    if (band !== over) over = band;
  }}
  ondragleave={(ev) => {
    if (!isFiles(ev)) return;
    // Leaving the window, should the count drift: no element entered, pointer outside the page.
    const out =
      ev.relatedTarget === null &&
      (ev.clientX <= 0 || ev.clientY <= 0 || ev.clientX >= innerWidth || ev.clientY >= innerHeight);
    if (--depth <= 0 || out) close();
  }}
  ondrop={(ev) => {
    if (!isFiles(ev)) return;
    ev.preventDefault();
    const band = bandOf(ev);
    close();
    if (off()) return;
    const dt = ev.dataTransfer!;
    if (band === "review") void p.readDrop(dt, { review: true });
    else if (band === "aside") void p.readDrop(dt, { review: true, on: false });
    else void p.readDrop(dt, { review: false, author: band === "none" ? "" : band.slice(2) });
  }}
  onkeydown={(ev) => {
    if (shown && ev.key === "Escape") close();
  }}
/>

{#if shown}
  <div class="overlay" role="presentation">
    <p class="lead">
      Drop on an author to label all {files}. Drop anywhere else to review them and label each.
    </p>
    <div class="bands" class:compact={p.authors.length > 8}>
      {#each p.authors as a (a)}
        {@const key = `a:${a}`}
        <div class="band" class:over={over === key} data-band={key}>
          <span><Swatch color={p.colorOf(a)} />{a} <span class="meta">· {texts(a)} texts</span></span>
          <span class="act">{over === key ? `Add ${files} as ${a}` : `Add as ${a}`}</span>
        </div>
      {/each}
      <div class="band" class:over={over === "none"} data-band="none">
        <span><Swatch hollow />No author <span class="meta">· under test</span></span>
        <span class="act">{over === "none" ? `Add ${files} with no author` : "Add with no author"}</span>
      </div>
      <div class="band muted" class:over={over === "aside"} data-band="aside">
        <span>Set aside <span class="meta">· review, with Analyse off</span></span>
        <span class="act">{over === "aside" ? `Review ${files}, set aside` : "Review, switched off"}</span>
      </div>
    </div>
    <div class="review" class:over={over === "review"} data-band="review">
      <strong>Review {files} before adding</strong>
      <span class="meta">
        Authors are read from headers, folder and file names, and <code>--- Name 01</code> lines. You
        fix the rest.
      </span>
    </div>
  </div>
{/if}

<style>
  .overlay {
    position: fixed;
    inset: 0;
    z-index: var(--z-toast);
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-6) max(var(--space-4), calc((100vw - var(--page-max)) / 2));
    background: color-mix(in oklab, var(--color-bg) 96%, transparent);
    backdrop-filter: blur(0.25rem);
  }

  .lead {
    margin: 0;
    color: var(--color-accent);
    font-size: var(--text-sm);
  }

  .bands {
    display: grid;
    gap: var(--space-2);
  }

  .bands.compact {
    grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr));
  }

  .band {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    min-block-size: 3rem;
    padding: var(--space-2) var(--space-4);
    font-weight: var(--weight-bold);
    background: var(--color-surface);
    border: var(--border-width) dashed var(--color-border);
    border-radius: var(--radius-md);
  }

  .compact .band {
    min-block-size: 2.25rem;
    font-size: var(--text-sm);
  }

  .band > span:first-child {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-inline-size: 0;
  }

  .muted {
    color: var(--color-text-muted);
  }

  .meta,
  .act {
    font-size: var(--text-xs);
    font-weight: var(--weight-normal);
    color: var(--color-text-muted);
  }

  .compact .act {
    display: none;
  }

  .over {
    border: var(--chart-stroke) solid var(--color-accent);
    background: color-mix(in oklab, var(--color-accent) 8%, var(--color-surface));
  }

  .compact .over .act {
    display: inline;
  }

  .over .act {
    color: var(--color-accent);
  }

  .review {
    flex: 1;
    min-block-size: 8rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
    text-align: center;
    color: var(--color-accent);
    background: var(--color-surface);
    border: var(--chart-stroke) dashed var(--color-accent);
    border-radius: var(--radius-md);
  }

  .review.over {
    border-style: solid;
  }

  code {
    font-size: var(--text-xs);
  }
</style>
