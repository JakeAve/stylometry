<script lang="ts">
  // A combobox for an author: typing filters the project's authors, ↵ picks the highlighted one
  // (the first match), and the list ends with "+ New author" for what was typed and "No author".
  let {
    authors,
    value = "",
    onpick,
    autofocus = false,
    oncancel,
    placeholder = "Author",
    up = false,
    extra = [],
  }: {
    authors: string[];
    value?: string;
    onpick: (author: string) => void;
    autofocus?: boolean;
    // Esc or leaving the field without picking.
    oncancel?: () => void;
    placeholder?: string;
    // Opens the list above the field, for a field at the bottom of the screen.
    up?: boolean;
    // Choices after "No author" that aren't an author ("Leave out"); picking one runs it.
    extra?: { label: string; run: () => void }[];
  } = $props();

  const id = $props.id();
  // svelte-ignore state_referenced_locally
  let typed = $state(value);
  let open = $state(false);
  let active = $state(0);
  // Whether ↑/↓ chose an option since the last keystroke: ↵ on an empty field picks only then.
  let moved = false;
  let input = $state<HTMLInputElement>();

  const options = $derived.by(() => {
    const t = typed.trim();
    const q = t.toLowerCase();
    const out: { label: string; a: string; run?: () => void }[] = authors
      .filter((a) => a.toLowerCase().includes(q))
      .map((a) => ({ label: a, a }));
    if (t && !authors.includes(t)) out.push({ label: `+ New author “${t}”`, a: t });
    out.push({ label: "No author", a: "" }, ...extra.map((e) => ({ ...e, a: "" })));
    return out;
  });

  export const focus = () => input?.focus();
  $effect(() => {
    if (!autofocus || !input) return;
    input.focus();
    open = true;
  });

  const pick = (o: (typeof options)[number]) => {
    open = false;
    moved = false;
    typed = "";
    if (o.run) o.run();
    else onpick(o.a);
  };
</script>

<span class="picker" class:up>
  <input
    bind:this={input}
    bind:value={typed}
    {placeholder}
    aria-label={placeholder}
    role="combobox"
    aria-expanded={open}
    aria-controls="{id}-list"
    aria-autocomplete="list"
    aria-activedescendant={open ? `${id}-${active}` : undefined}
    autocomplete="off"
    onfocus={(ev) => {
      ev.currentTarget.select();
      open = true;
    }}
    oninput={() => {
      open = true;
      active = 0;
      moved = false;
    }}
    onblur={() => {
      open = false;
      oncancel?.();
    }}
    onclick={(ev) => ev.stopPropagation()}
    onkeydown={(ev) => {
      ev.stopPropagation();
      if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
        ev.preventDefault();
        open = true;
        moved = true;
        const n = options.length;
        active = (active + (ev.key === "ArrowDown" ? 1 : n - 1)) % n;
      } else if (ev.key === "Enter") {
        ev.preventDefault();
        if (!typed.trim() && !moved) return;
        pick(options[Math.min(active, options.length - 1)]);
      } else if (ev.key === "Escape") {
        ev.preventDefault();
        input?.blur();
      }
    }}
  />
  {#if open}
    <ul id="{id}-list" role="listbox" aria-label="Authors">
      {#each options as o, i (o.label)}
        <li
          id="{id}-{i}"
          role="option"
          aria-selected={i === active}
          class:new={o.label.startsWith("+")}
          class:none={!o.a}
          onmousedown={(ev) => {
            ev.preventDefault(); // keep focus, so blur doesn't cancel first
            pick(o);
          }}
        >
          {o.label}
        </li>
      {/each}
    </ul>
  {/if}
</span>

<style>
  .picker {
    position: relative;
    display: inline-block;
  }

  input {
    inline-size: 100%;
    min-inline-size: 10rem;
    font-size: var(--text-sm);
  }

  ul {
    position: absolute;
    inset-block-start: 100%;
    inset-inline-start: 0;
    z-index: var(--z-dropdown);
    min-inline-size: 100%;
    max-block-size: 16rem;
    margin: var(--space-1) 0;
    padding: var(--space-1) 0;
    overflow-y: auto;
    list-style: none;
    font-size: var(--text-sm);
    font-family: var(--font-sans);
    text-align: left;
    color: var(--color-text);
    background: var(--color-surface);
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-2);
  }

  .up ul {
    inset-block: auto 100%;
  }

  li {
    padding: var(--space-1) var(--space-3);
    white-space: nowrap;
    cursor: pointer;
  }

  li[aria-selected="true"] {
    background: color-mix(in oklab, var(--color-accent) 12%, transparent);
  }

  .new,
  .none {
    color: var(--color-text-muted);
  }
</style>
