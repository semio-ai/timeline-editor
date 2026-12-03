---
"@semio/timeline-editor": minor
---

The track list and the control list draw their rows on `@semio/ui`'s tree primitives: each row is a `TreeRow`, a control list flattens its groups with `flattenTree` and `useCollapsibleTree`, and both lists take keyboard focus as a `TreeNavRoot` — Up/Down/Home/End between rows, Right/Left to expand and collapse (Left from a leaf to its parent), Space to select as a click does, Enter into a row's first control and Escape back out.

A row's violation marker and a host's notice sit in a status column of their own (slot E), after the key strip or the track properties, kept on every row so the strips line up. The left column's grid gains that slot; the filter, timeline, time and playback rows leave it empty.
