<script lang="ts">
  import { AUTHOR_WORDS, TEXT_WORDS, type ProjectState } from "../project.svelte";
  import Notice from "../ui/Notice.svelte";

  // Why the comparisons are Provisional and how to fix it, once at the top of each section that
  // leans on the reference corpus: one line per author with a single text.
  let { p }: { p: ProjectState } = $props();

  const n = (v: number) => v.toLocaleString();
  const thin = $derived(
    p.thin.map((author) => {
      const s = p.measured.find((e) => e.on && e.text.trim() && e.author.trim() === author)!;
      return { author, s, words: s.m.words, pieces: Math.floor(s.m.words / TEXT_WORDS) };
    }),
  );
  const names = $derived(
    p.thin.length === 1 ? p.thin[0] : `${p.thin.slice(0, -1).join(", ")} and ${p.thin.at(-1)}`,
  );
</script>

{#snippet add(author: string)}
  <button type="button" class="quiet" onclick={() => p.openDrawer(null, { author })}>
    + Add a {author} text, about {n(TEXT_WORDS)} words or more
  </button>
{/snippet}

{#if thin.length}
  <Notice warning>
    <p>
      <strong>Provisional:</strong>
      {names}
      {p.thin.length === 1 ? "has" : "have"} only one text{p.thin.length === 1 ? "" : " each"}, so
      words are weighed against the reference corpus and there's no track record for
      {p.thin.length === 1 ? p.thin[0] : "them"} yet.
    </p>
    {#each thin as t (t.author)}
      {#if t.words >= AUTHOR_WORDS}
        <p>
          {t.author}'s one text has {n(t.words)} words, enough on its own.
          <button type="button" class="quiet" onclick={() => p.chunk(t.s.id, t.pieces)}>
            Split it into {t.pieces} samples
          </button>
          of about {n(TEXT_WORDS)} words to compare without the reference, or
          {@render add(t.author)}
        </p>
      {:else}
        <p>
          {t.author} has {n(t.words)} words; aim for about {n(AUTHOR_WORDS)}.
          {@render add(t.author)}
          {#if t.pieces >= 2}
            <button type="button" class="quiet" onclick={() => p.chunk(t.s.id, t.pieces)}>
              Split into {t.pieces} chunks
            </button>
          {/if}
        </p>
      {/if}
    {/each}
  </Notice>
{/if}
