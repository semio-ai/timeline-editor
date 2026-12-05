---
"@semio/timeline-editor": patch
---

Draw a row of more than 64 keys as batches that look and behave like its keys: the keys as one instanced mesh, their stamp lines, the curve as one line per unbroken run and the area fill as one mesh, each in the look the row's own keys and segments have at rest, through the view-switch morph and the selected backdrop's spring. The keys and segments near the pointer are mounted as real ones, so hover, drag, the key menu, click, shift-click and notes work on every key at every zoom, with touch and pen taps included. Dropping a dragged key onto another key replaces that key. Each key's lookups into its row go through one shared index, and `useAltKeyPressed` shares one pair of window listeners across components. A clip keyed at every 20 ms frame across 29 joints (8,700 keys) opens where it stalled the page, and switching it to Spline View no longer exhausts the page's memory.
