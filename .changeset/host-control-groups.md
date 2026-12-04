---
"@semio/timeline-editor": minor
---

A host can organize each namespace's controls itself: `controlGroups` (keyed by namespace id) nests that namespace's track rows in the host's groups, at any depth, in place of the groups an animation saves, and `AnimatableControlList` takes the same groups as `tree`, backing each group row with the track row of that group so every level keys, selects and tints as a track group does. A group's own tracks still group by their animatable's group; a track no group places shows after the groups.

A row's violation marker is a button: pressing it opens the violation popover a band opens on the canvas, listing every violation the marker counts across the row's timeline, without selecting the row. The timeline row with the track picker carries the same marker for the tracks the picker includes.
