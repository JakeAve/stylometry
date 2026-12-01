---
name: design-system
description: Use when a change to the stylometry app is about design or components (layout, a chart, a table, a panel, an interaction, styling), or when planning one. Not needed for plumbing such as meta tags, OG images, routing or data wiring. Sets the page order, the component hierarchy, the chart anatomy, how hover, selection, zoom and drill-down work on every graph, and the calm scholarly visual language. For token and unit conventions it defers to the frontend skill.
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
   show one sentence naming what is missing instead ("Needs two authors with
   two ticked texts each").
3. **Every mark is live.** Any dot, bar, leaf or word on any chart has a hover
   card, can be clicked to focus its text everywhere, and leads to the words
   behind it. 2-D maps and long strips zoom and pan.
4. **Calm and scholarly.** Reads like an interactive journal article: paper
   background, serif headings and takeaways, prose at `--measure`, quiet
   chrome. Colour belongs to data; the accent belongs to interaction and focus.
5. **Desktop first.** Designed for a laptop, sensible down to 48rem (tablet);
   on phones it must not break, nothing more.

## Page order

One long page with a sticky section nav. Order is answer → evidence → method.

The page frame is wide (`--page-max`, about 72rem): tables, charts and maps
use its full width, and paired charts (the two maps, radar and flags) sit
side by side at ≥ 64rem. Prose, takeaways and hints stay at `--measure`.

```
ProjectsPage (no ?p=)  saved projects table, + New project
ProjectPage
  ProjectHeader        ◂ Projects · project name (inline edit) · save status
  SectionNav (sticky)  Texts · Style · Attribution ›(sub-anchors) · focus chip
  TextsSection         toolbar (filter, + Sample, Add files, counts) / SamplesTable
  StyleSection         Radar, Flags
  AttributionSection   Verdict → Where each text sits → Maps (LDA | PCA side by
                       side ≥ 64rem) → Along each text → Words that separate
                       them → Consensus tree → Track record by vocabulary size
SampleDrawer           opens on demand, never permanently on the page
HoverCard              one instance for the whole app
```

## Component hierarchy

Each component has one concern. Three layers, imports only point down:

| Layer                  | Folder                              | Knows about                                                   | Examples                                                                            |
| ---------------------- | ----------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Pages and sections     | `src/lib/sections/`                 | the project, stores, which views exist                        | `ProjectPage`, `TextsSection`, `AttributionSection`                                 |
| Views (charts, tables) | `src/lib/charts/`, `src/lib/texts/` | one dataset passed as props; emit through the selection store | `Radar`, `StripPlot`, `ScatterMap`, `RollingStrip`, `ConsensusTree`, `SamplesTable` |
| Primitives             | `src/lib/ui/`                       | nothing about stylometry                                      | `ChartCard`, `HoverCard`, `ZoomPane`, `Drawer`, `Swatch`, `Chip`, `Notice`          |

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
- Axis labels say direction in words ("← closer to Mormon").

## Marks: encoding and states

- **Colour = group (author/voice).** One `colorOf(author)` for the whole app,
  stable in project order, from `--series-1..10`. Never compute colours inside
  a chart.
- **Shape/fill = role.** Known text: filled. Text under test (no author):
  hollow ring in ink. Held-out text that lands with another group: filled in
  its own colour with an ink outline. Never use colour alone for meaning.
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

The samples table is the home view and must stay fast to scan and edit with
hundreds of texts:

- Sticky header, compact rows, numbers right-aligned in `tabular-nums`.
- Grouped by author with collapsible group rows showing ticked/total and words.
- Columns: analyse checkbox, colour swatch (on the radar or not), name,
  author (editable in the cell, with the project's authors as suggestions),
  words with a status (needs 100, low confidence).
- Click a row focuses it (same focus as charts); double-click or Enter opens
  the drawer. Shift-click ranges on checkboxes. ↑/↓ move between rows.
- Toolbar above: filter box, + Sample, Add files, "n of m analysed".

## Visual language

- **Type:** headings (h1–h3) and takeaways in a system serif stack
  (`--font-serif`); UI, labels and tables in `--font-sans`; numbers in
  `tabular-nums`. Sentence case everywhere.
- **Surface:** warm paper `--color-bg`, cards on `--color-surface` with a
  hairline border, no heavy shadows. Generous vertical rhythm between
  sections (`--space-7`), tight inside cards.
- **Colour:** data series only for data; the accent for focus, links and the
  active nav item; danger only for destructive actions. Both light and dark
  must be checked.
- **Motion:** state changes (hover, focus dimming, zoom reset) ease over
  `--duration-base`; nothing animates on load; respect
  `prefers-reduced-motion`.
- **Copy:** say what a number means in words and give its unit ("per 1,000
  words", "standard deviations from the reference"). Round in L0/L1; full
  precision in L2.

## Checklist before finishing a UI change

- Is it in the right layer, with one concern?
- Does every new mark have hover, focus, dim and keyboard states?
- Does the chart sit in a `ChartCard` with a takeaway and both disclosures?
- Does it say what's missing instead of drawing an empty chart?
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
