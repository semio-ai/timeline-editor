---
"@semio/timeline-editor": minor
---

A track row has one status marker. A host's `RowNotice` now returns statements as data, `RowStatusItem`s each a `warning` or a `note`, instead of a rendered node, and the marker lists them after the row's violations in one popover: violations, then warnings, then notes, each entry in its track's colour. A group or aggregate row rolls up its children's statements. The marker's glyph is the triangle (`alert`) for a violation or warning, and the circle (`danger-circle`) for notes alone; nothing else draws in the status slot. `AnimatableControl` and `TrackControl` take `statusItems` for a host's statements about one control.

The marker opens on a real pointer press and shows its tooltip on a real hover. Enter on a row steps into its first control that can take focus.
