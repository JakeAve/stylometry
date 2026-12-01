---
paths:
  - "src/**/*.svelte"
  - "src/**/*.css"
---

# Design files

If the change is about design or components (layout, a chart, a table, a
panel, an interaction, styling), load the `design-system` skill
(`.claude/skills/design-system/SKILL.md`) first and run its checklist before
finishing. Skip it for plumbing: meta tags, OG images, routing, data wiring,
or a change that leaves what the user sees and does untouched.

If the request conflicts with the skill, ask the developer which should win;
when the skill changes, the edit goes in the same PR.
