<script lang="ts">
  import { balancedAccuracy, type leaveOneOut, type Model, type Tested } from "../attribution";
  import ChartCard from "../ui/ChartCard.svelte";
  
  type Props = {
    model: Model;
    vocab: string[];
    tested: Tested[];
    loo: ReturnType<typeof leaveOneOut>;
  };
  let { model, vocab, tested, loo }: Props = $props();

  const authors = $derived(model.authors);
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const fmt = (v: number | null) => (v === null ? "—" : v.toFixed(2));
  // The three closest authors, shaded in Numbers; with two authors that's everyone, so none.
  const near = (t: Tested) =>
    new Set(
      authors.length > 2
        ? t.d
            .map((v, k) => [v ?? Infinity, k])
            .sort((a, b) => a[0] - b[0])
            .slice(0, 3)
            .map(([, k]) => k)
        : [],
    );
  const takeaway = $derived(
    `${tested.map((t) => `${t.label} sits closer to ${t.best}`).join("; ")}. Holding out one known text at a time, ${loo.correct} of ${loo.total} go back to the right author (${pct(balancedAccuracy(loo.byAuthor))} per author, where guessing gets ${pct(1 / authors.length)}).`,
  );
</script>

<ChartCard id="verdict-title" title="Who each text sits with" {takeaway}>
  {#snippet numbers()}
    <table>
      <caption>
        Cosine Delta to each author's known texts over their {vocab.length} most frequent words; lower
        is closer.
      </caption>
      <thead>
        <tr>
          <th scope="col">Text</th>
          {#each authors as a (a)}<th scope="col">to {a}</th>{/each}
          <th scope="col">Closer to</th>
        </tr>
      </thead>
      <tbody>
        {#each tested as t (t.id)}
          {@const n = near(t)}
          <tr>
            <th scope="row">{t.label}</th>
            {#each t.d as d, k (k)}<td class:best={authors[k] === t.best} class:near={n.has(k)}
                >{fmt(d)}</td
              >{/each}
            <td class="best">{t.best}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    <table>
      <caption>Track record by author: known texts that go back to their author when held out.</caption>
      <thead>
        <tr><th scope="col">Author</th><th scope="col">Back to author</th></tr>
      </thead>
      <tbody>
        {#each loo.byAuthor as a (a.author)}
          <tr><th scope="row">{a.author}</th><td>{a.correct} of {a.total}</td></tr>
        {/each}
      </tbody>
    </table>
  {/snippet}
  {#snippet howTo()}
    <p>
      Each author is the average of their known texts. A text goes to the author it is closest to
      by Cosine Delta (Burrows' Delta measured as an angle): the {vocab.length} most frequent words of
      the known texts, each word's rate per 1,000 words scored against the known texts' own mean and
      spread. The baseline is your known texts.
    </p>
    <p>
      The track record refits without each known text in turn and checks whether it goes back to
      its author. "Per author" averages each author's own hit rate, so a big author can't hide a
      small one that always fails.
    </p>
  {/snippet}
</ChartCard>

<style>
  table + table {
    margin-top: var(--space-4);
  }

  .best {
    font-weight: var(--weight-bold);
  }

  .near {
    background: color-mix(in oklab, var(--color-accent) 22%, transparent);
  }
</style>
