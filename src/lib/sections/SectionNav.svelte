<script lang="ts">
  const SECTIONS = [
    { id: "texts", label: "Texts" },
    { id: "each-text", label: "Each text" },
    { id: "comparing", label: "Comparing texts" },
    { id: "verdict", label: "Verdict" },
  ];

  let nav = $state<HTMLElement>();
  let active = $state("texts");
  let subs = $state<{ id: string; label: string }[]>([]);

  // The section in view is the last one whose top has passed under the nav. Its sub-anchors are
  // the chart headings it holds right now, so charts that appear later join without a list here.
  function track() {
    const line = (nav?.getBoundingClientRect().bottom ?? 0) + 1;
    let id = SECTIONS[0].id;
    for (const s of SECTIONS) {
      const el = document.getElementById(s.id);
      if (el && el.getBoundingClientRect().top <= line) id = s.id;
    }
    // At the very bottom the last section is in view even if its top never reaches the nav.
    const { scrollHeight } = document.documentElement;
    if (scrollHeight > innerHeight + 2 && innerHeight + scrollY >= scrollHeight - 2)
      id = SECTIONS.at(-1)!.id;
    active = id;
    const next = [...(document.getElementById(id)?.querySelectorAll("h3[id]") ?? [])].map((h) => ({
      id: h.id,
      label: h.textContent!.trim(),
    }));
    if (next.map((s) => s.id).join() !== subs.map((s) => s.id).join()) subs = next;
  }

  $effect(() => {
    track();
    // Charts come and go as texts are ticked, so headings are re-read when the page changes size.
    const resize = new ResizeObserver(track);
    resize.observe(document.body);
    return () => resize.disconnect();
  });
</script>

<svelte:window onscroll={track} />

<nav bind:this={nav} aria-label="Sections">
  <div class="frame">
    <ul class="main">
      {#each SECTIONS as s (s.id)}
        <li>
          <a href="#{s.id}" aria-current={active === s.id ? "location" : undefined}>{s.label}</a>
        </li>
      {/each}
    </ul>
    {#if subs.length}
      <ul class="subs" aria-label="In this section">
        {#each subs as s (s.id)}
          <li><a href="#{s.id}">{s.label}</a></li>
        {/each}
      </ul>
    {/if}
  </div>
</nav>

<style>
  nav {
    position: sticky;
    top: 0;
    z-index: var(--z-dropdown);
    background: var(--color-bg);
    border-bottom: var(--border-width) solid var(--color-border);
  }

  .frame {
    padding-top: var(--space-2);
    padding-bottom: var(--space-2);
    gap: var(--space-1);
  }

  ul {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-4);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  a {
    color: var(--color-text-muted);
    text-decoration: none;
    transition: color var(--duration-base) var(--ease-out);
  }

  a:hover {
    color: var(--color-text);
  }

  .main a {
    display: inline-block;
    font-size: var(--text-sm);
    padding-bottom: var(--space-1);
    border-bottom: var(--chart-stroke) solid transparent;
  }

  .main a[aria-current] {
    color: var(--color-accent);
    border-bottom-color: var(--color-accent);
  }

  .subs {
    font-size: var(--text-xs);
  }

  .subs li::before {
    content: "› ";
    color: var(--color-text-muted);
  }
</style>
