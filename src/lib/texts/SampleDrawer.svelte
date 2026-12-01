<script lang="ts">
  import { tick } from "svelte";
  import { TEXT_WORDS, type ProjectState } from "../project.svelte";
  import ConfirmButton from "../ui/ConfirmButton.svelte";
  import Drawer from "../ui/Drawer.svelte";
  import Swatch from "../ui/Swatch.svelte";

  let { p }: { p: ProjectState } = $props();

  let textarea = $state<HTMLTextAreaElement>();
  // Each openDrawer call puts the cursor in the text, so + Sample is ready to paste into.
  $effect(() => {
    if (!p.drawerFocus) return;
    void tick().then(() => {
      if (!textarea) return;
      textarea.focus({ preventScroll: true });
      textarea.setSelectionRange(0, 0);
      textarea.scrollTop = 0;
    });
  });
</script>

<Drawer
  open={p.drawerOpen && !!p.current}
  label={p.current ? `Edit ${p.current.name}` : "Edit text"}
  onclose={() => (p.drawerOpen = false)}
  inert={p.taken}
>
  {#if p.current}
    {@const current = p.current}
    {@const words = p.measured.find((e) => e.id === current.id)?.m.words ?? 0}
    <!-- Keyed, so state such as an armed Remove never carries over to another text. -->
    {#key current.id}
    <div
      class="body"
      role="group"
      aria-label="Text"
      ondragover={(ev) => ev.preventDefault()}
      ondrop={(ev) => {
        ev.preventDefault();
        void p.load(ev.dataTransfer?.files);
      }}
    >
      <div class="head">
        {#if p.swatch(current)}<Swatch color={p.swatch(current)} />{/if}
        <input class="name" aria-label="Name" bind:value={current.name} autocomplete="off" />
      </div>
      <input
        aria-label="Author"
        placeholder="Author (optional)"
        list="drawer-authors"
        bind:value={current.author}
        autocomplete="off"
      />
      <textarea
        bind:this={textarea}
        aria-label="{current.name} text"
        bind:value={current.text}
        spellcheck="false"
        autocomplete="off"
        placeholder="Paste a text of 100 words or more, or drop .txt files here."
      ></textarea>
      <p class="hint status">
        <span class="count">
          {words.toLocaleString()} of ~{TEXT_WORDS.toLocaleString()} words
        </span>
        <span role="status">{p.analysing ? "Running analytics…" : ""}</span>
      </p>
      {#if p.parts.length > 1}
        <p class="hint">
          This holds {p.parts.length} texts marked with "---" lines.
          <button type="button" class="quiet" onclick={p.split}>Split into {p.parts.length} samples</button>
        </p>
      {/if}
      <div class="remove">
        <ConfirmButton
          label="Remove"
          confirm="Remove for good"
          name={current.name}
          onconfirm={() => p.remove(current.id)}
        />
      </div>
      <datalist id="drawer-authors">
        {#each p.authors as a (a)}<option value={a}></option>{/each}
      </datalist>
    </div>
    {/key}
  {/if}
</Drawer>

<style>
  .body {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    min-block-size: 0;
  }

  .head {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  .name {
    flex: 1;
    min-inline-size: 0;
    font-weight: var(--weight-bold);
  }

  textarea {
    flex: 1;
    min-block-size: 12rem;
    resize: none;
  }

  /* Holds its line while empty, so the message appearing doesn't shift the drawer. */
  .status {
    display: flex;
    justify-content: space-between;
    gap: var(--space-3);
    min-block-size: 1lh;
  }

  .count {
    font-variant-numeric: tabular-nums;
  }

  .remove {
    align-self: flex-start;
  }
</style>
