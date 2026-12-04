---
"@semio/timeline-editor": patch
---

Draw a row whose keys sit closer than they can be picked out one by one as one batch: its keys as one instanced mesh, in their look at rest, and its curve as one line per unbroken run, with no hover, drag or menu per key, until zoomed in far enough to tell the keys apart. A longer row that is not dense draws only the keys in view, with an overscan, and the segments that reach them; a dragged key stays drawn wherever it moves. A row of at most 64 keys draws them all. Each key's lookups into its row go through one shared index, and `useAltKeyPressed` shares one pair of window listeners across components. A clip keyed at every 20 ms frame across 29 joints (8,700 keys) opens at full height in under a second, where it stalled the page for half a minute, and switching it to Spline View no longer exhausts the page's memory.
