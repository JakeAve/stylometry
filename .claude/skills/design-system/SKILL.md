---
name: design-system
description: Use when a change to the stylometry app is about design or components (layout, a chart, a table, a panel, an interaction, styling), or when planning one. Not needed for plumbing such as meta tags, OG images, routing or data wiring. Sets the page order, the component hierarchy, the chart anatomy, baselines and Provisional results, how hover, selection, zoom and drill-down work on every graph, and the calm scholarly visual language. For token and unit conventions it defers to the frontend skill.
---

# Stylometry design system

A project-based, graph-heavy reading tool. People paste many texts, then look at
how their styles differ: to attribute a disputed text, and just as often to see
how one writer's voices differ (Joseph Smith public vs revelation; Huck vs Jim vs
Tom). "Author" is whatever label the user gives a group, voices included. Never
design as if attribution were the only question.

Style values come from `src/styles/tokens.css` custom properties, sizes in rem
(see the `frontend` skill); add a token when a component first needs one.
This file decides _what_ to build and _where_.

## The five rules

1. **Texts are home.** The texts being analysed are the first thing on the page;
   every chart is a view of them.
2. **Disclose in three levels.** L0 a plain-English takeaway sentence, always
   shown. L1 the interactive chart, shown. L2 numbers and method, behind a
   `<details>`. Never show a control or chart before it can say something:
   show one sentence naming what is missing instead, using the view's real
   minimum ("Needs a third text to show how they cluster"). A chart that has
   enough data but is still being worked out shows pending (see Chart
   anatomy), never the missing sentence. Show as much as
   the maths allows from as little text as possible; when a result leans on
   a fallback, show it and say so (see Baselines and sample size).
3. **Every mark is live.** Any dot, bar, leaf or word on any chart has a hover
   card, can be clicked to focus its text everywhere, and leads to the words
   behind it. 2-D maps and long strips zoom and pan.
4. **Calm and scholarly.** Reads like an interactive journal article: paper
   background, serif headings and takeaways, prose at `--measure`, quiet
   chrome. Colour belongs to data; the accent belongs to interaction and focus.
5. **Desktop first.** Designed for a laptop, sensible down to 48rem (tablet);
   on phones it must not break, nothing more.

## Page order

One long page with a sticky section nav. Sections are split by the question
they answer, not by method, smallest first: each text on its own, then texts
against each other, then the verdict. Every section shows something from the
first text pasted. Within a section, order is answer → evidence → method, and
the verdict's one line also sits in the header so the answer comes first.

The page frame is wide (`--page-max`, about 72rem): tables, charts and maps
use its full width, and paired charts (the two maps, radar and flags) sit
side by side at ≥ 64rem. Prose, takeaways and hints stay at `--measure`.

```
ProjectsPage (no ?p=)  saved projects table, + New project
ProjectPage
  ProjectHeader        ◂ Projects · project name (inline edit) · save status;
                       below it the verdict line when there is one
  SectionNav (sticky)  Texts · Each text · Comparing texts · Verdict
                       ›(sub-anchors) · focus chip
  TextsSection         toolbar (+ Add text, Add files, All · Analysed · Set aside
                       chips, counts, "Reading 214 of 500 files") / ReviewPanel
                       while dropped files wait / TextsTable, or one drop zone
                       while the project has no texts
  EachTextSection      how one text writes against writing in general, from
                       1 text: Radar | Flags → Words it overuses and avoids →
                       Along the text (against its own average) → Among the
                       reference corpus. Shows the focused text (default: the
                       first with no author, else the first); the radar keeps
                       its several shapes.
  ComparingSection     how the texts and groups differ: Distances between
                       texts (2 texts) → How the texts cluster (PCA, 3 texts)
                       | Author map (LDA, 2 groups × 2; one axis with a lane
                       per author until a third group) → Words that separate
                       the groups → Along each text → Consensus tree (3 texts)
  VerdictSection       only when a text has no author: Who it sits with →
                       Where each text sits → Track record by vocabulary size
SampleDrawer           opens on demand, never permanently on the page
DropOverlay            covers the viewport while files are dragged over the page
SelectionBar, Toast    float at the bottom of the viewport, stacked
HoverCard              one instance for the whole app
```

## Component hierarchy

Each component has one concern. Three layers, imports only point down:

| Layer                  | Folder                              | Knows about                                                   | Examples                                                                                      |
| ---------------------- | ----------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Pages and sections     | `src/lib/sections/`                 | the project, stores, which views exist                        | `ProjectPage`, `TextsSection`, `ComparingSection`                                             |
| Views (charts, tables) | `src/lib/charts/`, `src/lib/texts/` | one dataset passed as props; emit through the selection store | `Radar`, `StripPlot`, `ScatterMap`, `RollingStrip`, `ConsensusTree`, `TextsTable`             |
| Primitives             | `src/lib/ui/`                       | nothing about stylometry                                      | `ChartCard`, `HoverCard`, `ZoomPane`, `Drawer`, `Swatch`, `Chip`, `Switch`, `Notice`, `Toast` |

- Maths stays in plain `.ts` modules (`attribution.ts`, `lda.ts`, `tree.ts`,
  with tests); components only lay out what those return. Slow jobs go
  through `background.ts`.
- `App.svelte` only routes (`?p=`, `?new`, none) and mounts the page.
- Make a component when it has behaviour or structure used twice. Plain
  element styling (button, input, table, details, `.unit`, `.hint`,
  `.scroll`) lives in `app.css` as global element and utility styles, not in
  wrapper components.
- A chart file over ~250 lines is doing two jobs: split out its axis,
  legend or data-shaping.

## Chart anatomy

Every chart is wrapped in `ChartCard`, so they all read the same way:

```
┌ h3 Title ─────────────────────── [controls] [⟲ reset zoom] ┐
│ Takeaway: one computed plain-English sentence (serif)       │  L0
│ ┌ figure ────────────────────────────────────────────────┐  │
│ │ chart                                                  │  │  L1
│ └────────────────────────────────────────────────────────┘  │
│ legend: swatch + author, clickable                          │
│ ▸ Numbers          (data table, the accessible fallback)    │  L2
│ ▸ How to read this (method, axes, units, caveats)           │  L2
└─────────────────────────────────────────────────────────────┘
```

- Title says what the chart shows in words ("Where each text sits"), not the
  method name ("Cosine Delta strip plot"). The method goes in "How to read this".
- The takeaway is derived from the data, e.g. "Alma 36 sits closer to Alma
  than to Mormon, and 9 of 10 held-out Alma texts land on the right side."
- Controls are quiet selects/toggles on the title row, only when they change
  the view.
- Insufficient data replaces the figure with a `Notice` sentence; the card
  and title stay so the nav and page don't jump.
- **Pending.** A slow view (one that runs in the worker) shows its card at
  once with `pending`: "Working it out…" in the takeaway's place, holding
  two lines (`--takeaway-min-height`), and a still placeholder block at the
  figure's final height, with the legend and
  disclosures already in place, so nothing below moves when it fills in.
  Pass the height the figure will have (`figureHeight`, or `figureRatio`
  for a viewBox that scales), worked out from the props; a 2-D map that
  waits keeps its tallest frame. A takeaway longer than two lines moves
  what's below by its extra lines when it fills in; don't fake a draft
  sentence to hold it. Re-running with a result already drawn keeps it and
  shows "Updating…" in the title row; never draw an old result against new
  props. Work it out on the page instead when that is cheap enough not to
  notice (the maps and track record below the "Loading charts…" gate, the
  tree under 20 texts), so a small project never flashes a skeleton; the
  vocabulary curve always waits on the worker. A value that waits (the
  track record) is `"pending"`, never `null`, so nothing says "not enough
  texts" while it is coming.
- A view that grows with texts² caps itself before it swamps the page: past
  about 80 texts the distance table lists each text's five nearest instead
  of every pair, and its Numbers and How to read this say so.
- A Provisional result keeps its figure and "Provisional" leads its
  takeaway. The `Notice` naming the cause and the fix sits once at the top of
  each section it affects (Comparing texts, Verdict), not on every card.
- "How to read this" always names the baseline the chart was measured
  against.
- Axis labels say direction in words ("← closer to Mormon").

## Baselines and sample size

Word-based views score each word against a baseline (its mean and spread).
Two exist, and the result is only as good as the one used:

- **The batch** (the project's own known texts, their most frequent words).
  Best for comparing texts and attributing: the Federalist test favoured it.
  Used by Comparing texts and Verdict whenever every group has ≥ 2 texts.
- **The reference corpus** (frozen, 135 chunks of five kinds of writing).
  What Each text compares against by definition, and the fallback for
  comparisons when any group has only one text. Only words common in the
  reference, with a floor on each word's spread and clipped z-scores, so
  rare words can't dominate.

When a comparison falls back to the reference it is **Provisional**, never
silently:

- The `Notice` (once per affected section) names the thin group and why it
  matters: "Provisional: Madison
  has only one text, so words are weighed against the reference corpus and
  there's no track record for Madison yet. Madison has 1,923 words; aim for
  about 5,000."
- It offers the fix: **+ Add a Madison text, about 2,000 words or more**
  (opens the drawer with the author filled in). From 4,000 words a single
  text can also be split into ~2,000-word samples; from 5,000 words
  splitting is the recommended fix and leads the notice ("Madison's one text
  has 6,240 words, enough on its own. Split it into 3 samples…").
- The caveat travels with the result: "Provisional" leads the takeaway, the
  thin group's marks are dashed, and the header's verdict line carries it.
- It clears by itself once every group has two texts; from then on the track
  record speaks for how strong the result is.

**Word ballpark** for attribution: about 2,000 words per text and 5,000 or
more per author (Eder; see the README's sample-size notes). The samples
table's author rows and the drawer show counts against these. The radar has
its own floors (100 words to plot, 500 for confidence).

## Marks: encoding and states

- **Colour = group (author/voice).** One `colorOf(author)` for the whole app,
  from `--series-1..10`. Automatic: authors by words, most first, take the
  series of their rank; past ten, grey. The author's swatch in the texts table
  opens a palette to pick another colour or **No colour**. Colours other
  authors hold are dimmed; picking one asks inline ("Nephi has this colour.
  Remove Nephi's colour and give it to Mormon?"), since that author loses
  theirs. A pick moves no other author: the rest keep their rank's series when
  it's free and only a freed series goes to the next author without one.
  Never compute colours inside a chart.
- **Shape/fill = role.** Known text: filled. Text under test (no author):
  hollow ring in ink. Held-out text that lands with another group: filled in
  its own colour with an ink outline. A group that makes a result
  Provisional: its marks dashed. Never use colour alone for meaning.
- **Shapes and bars for a text with no author** (radar, flags), where a ring
  can't stand in: the text takes the next series colour after the authors'
  (`colorOfSample`), so it never shares a colour with a group.
- **States**, the same on every chart:

| State          | Look                                                        |
| -------------- | ----------------------------------------------------------- |
| default        | `--mark-r`, fill as above                                   |
| hovered        | ring in `--color-text`, raised to top, hover card shown     |
| focused        | thicker accent ring, label always shown, raised             |
| dimmed         | everything else while something is focused: `--dim-opacity` |
| keyboard focus | same as hovered plus the focus outline                      |

## Interaction model

**Hover card.** A single app-level `HoverCard` replaces SVG `<title>`. Marks
call `hover.show(anchor, content)` / `hover.hide()`. Content, top down: swatch
and text name; author; the value with its unit in words; one plain sentence of
what it means; a faint hint "Click to focus". Flips to stay on screen; never
covers the mark it describes.

**Focus (selection).** One focused text at a time, held in
`src/lib/selection.svelte.ts` as `focus: { kind: "sample", id } | null`.
Clicking a mark focuses its text; it is then highlighted in every chart, the
samples table row, and the nav's focus chip. Click it again, click empty chart
space, or press Esc to clear. `kind` exists so groups and pinned sets can be
added later without changing call sites: write views against "is this mark in
the selection", never "is this the one id".

**Zoom and pan.** `ZoomPane` wraps 2-D maps, the strip plot and long
rolling strips. Plain wheel scrolls the page (it's a long page); ⌘/Ctrl +
wheel or trackpad pinch zooms at the pointer; drag pans once zoomed;
double-click zooms in; `⟲` reset appears only when zoomed. Marks and labels
keep their screen size while zoomed (scale radius and text by 1/k).

**Drill to the words.** Every mark leads to its evidence. From the hover card or
the focus chip: "Open text" and "Why here?". Both open the `SampleDrawer` for
the focused text: a non-modal right-side panel with tabs **Words** (the marker
words that place it where it is, with counts against each group) and **Text**
(the editor, with the passage behind a rolling-strip window highlighted). The
page stays usable behind it so charts update while editing.

**Keyboard.** Each chart's marks are one tab stop (roving tabindex); arrow keys
move between marks and show the hover card; Enter focuses; Esc clears. Hit
targets are at least 1.5rem even when the dot is smaller (an invisible larger
circle).

## Texts: table and drawer

The texts table is the home view and must stay fast to scan and edit with
hundreds of texts:

- Author › work › text. One group per author in its series colour, then
  **No author** (ink ring, "under test"); no other groups. A work is one
  source (texts split from one file share it); a work of one text, or an
  author's only work, shows no work row of its own. Author rows say "14 works · 286 of 312 texts analysed" and
  words against the ~5,000-word ballpark; author and work rows collapse, and
  start collapsed past about 50 texts.
- Sticky header, compact rows, numbers right-aligned in `tabular-nums`.
- Columns: select box, radar swatch (on the radar or not), name, author (a
  button that opens the author picker in the cell), words with a status
  (needs 100, low confidence), a quiet **Edit**, and an **Analyse** switch on
  the right. Author and work rows carry a select box and a switch too.
- **Analyse switch, not a checkbox.** Switching a text, work or author off
  sets it aside in place: the row dims and says "set aside", it keeps its
  author, and no analysis uses it. An author or work switch shows "some" when
  its texts differ; toggling it sets them all. The list and counts change at
  once; the analysis catches up once the switching pauses. Words: **Set
  aside** / **Bring back**, never "bench". Chips above the table show All ·
  Analysed · Set aside with counts; switching chips, or collapsing a group,
  drops the selected texts it hides.
- **Select box, not analyse.** The box selects: ⇧-click for a range, Space
  toggles the focused row, ⌘A all shown, Esc clears; an author or work box
  selects its texts. Selecting floats the **selection bar**: "n selected ·
  Author (type or pick) · Set aside / Bring back · Remove", keys A (author),
  S, ⌫, Esc. The author picker filters the project's authors, ↵ applies the
  first match (nothing while the field is empty), and ends with "+ New
  author" and "No author".
- Rename an author by editing its group row's name; renaming to an existing
  author merges the two.
- **Undo, not confirm.** Every change (set aside, relabel, rename, remove,
  a drop or review add, a paste, split) acts at once and is one undo step, named in a toast
  with **Undo**; ⌘Z / ⇧⌘Z outside fields. Undo restores only the texts the
  step changed, so typing done meanwhile survives. Nothing asks first,
  except taking another author's colour (see Marks), which is still undoable.
- Click a row focuses it (same focus as charts); Edit, double-click or Enter
  opens the drawer. Double-click alone is too hidden to be the only way in.
- **Files drop anywhere on the page, any time.** Dragging files over the page
  shows the drop overlay: a band per author (swatch, text count), **No
  author**, **Set aside** and a large **Review n files before adding** zone;
  the band under the pointer names its action ("Add 3 files as Thompson").
  Past about 8 authors the bands become a compact wrapping grid, all on
  screen. Esc or leaving the window cancels; the browser never opens a
  dropped file, and a read-only tab ignores drops and paste.
- **Dropping on an author** labels every text with it, no review. **No
  author** adds them unlabelled. Long files split into ~2,000-word texts and
  `--- Name 01` lines always split. New works show tinted "new" and the
  author row "+n" until the next change; the toast names what was added,
  what was skipped and why, with **Undo** and, when files were split, **Keep
  them whole**.
- **The review panel** (anywhere else, Set aside, or **Add files**) sits
  inline above the list, not a modal: a row per file with select box, file,
  work, author picker, where the author was read from, and what it becomes.
  An author not found is warning-tinted; a suggestion ("Alma?") is accepted
  with one click; an author new to the project gets a "new" tag; unreadable
  files are struck through with the reason. The same selection bar sets
  Author, No author, Set aside or Leave out on all selected. A file whose
  `--- Name` lines name two or more voices lists each one: to an author, a
  work by the file's author (the default unless the name is a project
  author), or Leave out, and "Remember these matches for this project".
  Past about 50 files the rows group by found author, collapsed.
- **Paste** outside a field adds one text with no author, named from its
  first line, with its author cell open for typing.
- **+ Add text** opens the drawer on a new text; the drawer takes typed or
  pasted text only, never dropped files.
- A new project starts with no texts: the list is one drop zone with Add
  files and "or paste a text".
- The drawer shows a text's word count against ~2,000, and its own Remove
  (with Undo).

## Visual language

- **Type:** headings (h1–h3) and takeaways in a system serif stack
  (`--font-serif`); UI, labels and tables in `--font-sans`; numbers in
  `tabular-nums`. Sentence case everywhere.
- **Surface:** warm paper `--color-bg`, cards on `--color-surface` with a
  hairline border, no heavy shadows. Generous vertical rhythm between
  sections (`--space-7`), tight inside cards.
- **Colour:** data series only for data; the accent for focus, links and the
  active nav item; danger only for destructive actions; warning
  (`--color-warning`, `--color-warning-bg`) only for a result to read with
  caution, such as Provisional: a gently tinted `Notice warning` with a "!"
  mark, and the word "Provisional" in the warning colour wherever it leads.
  Never for errors, never on chart marks. Both light and dark
  must be checked.
- **Motion:** state changes (hover, focus dimming, zoom reset) ease over
  `--duration-base`; nothing animates on load, pending skeletons included
  (no shimmer or pulse); respect
  `prefers-reduced-motion`.
- **Copy:** say what a number means in words and give its unit ("per 1,000
  words", "standard deviations from the reference"). Round in L0/L1; full
  precision in L2.

## Checklist before finishing a UI change

- Is it in the right layer, with one concern?
- Does every new mark have hover, focus, dim and keyboard states?
- Does the chart sit in a `ChartCard` with a takeaway and both disclosures?
- Does it say what's missing instead of drawing an empty chart, at the
  view's real minimum?
- If it's slow: does it run in the worker, show a still skeleton at the
  figure's final height while pending, and run on the
  page where it's cheap, so a small project shows no skeleton?
- Does it name its baseline, and say Provisional (with the fix) when it
  falls back to the reference?
- Any literal colour, px size or font name? Use a token.
- Checked in light and dark, at desktop width and at 48rem.
- Did this change confirm a departure from this skill? Then the skill edit
  is in the same PR.

## A living document

This skill records decisions, not laws. When the developer asks for something
that doesn't match it (a different layout, a new interaction, a broken rule),
don't silently follow either one: say which part of the skill it conflicts
with and ask whether the skill should change. If it should, update this file
in the same PR as the code, so the skill and the app never drift apart. Keep
it about how things should be, not a log of how the code is today.
