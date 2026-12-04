---
"@semio/timeline-editor": minor
---

One rule decides which rows and controls show as emphasized, and every surface reads it: the track list, the Controls list, and the canvas's lines, keys and handles in every track view, the spline view included.

- A line, a key, a track row or a control under the pointer emphasizes its row (`emphasisRowId`). A control with no track emphasizes its animatable when it knows its namespace: `AnimatableControlList` passes its `sourceNamespaceId` to each control as `namespaceId`.
- A drag holds its row's emphasis until it ends, whatever the pointer crosses, so the dragged line keeps its hover colour instead of flicking between it and its own.
- A host reports what is hovered on its own surfaces with `setLinkedEmphasis`, by namespace and animatable, and every row and control showing it is emphasized. A row is emphasized this way when every animatable it shows is linked, so a group row lights for its whole group and not for one child.
- `ownEmphasisTargets` gives a host what the editor emphasizes, to show elsewhere. `isRowEmphasized`, `isAnimatableEmphasized`, `useRowEmphasis` and `useAnimatableEmphasis` read the rule. `releaseEmphasis(rowId)` clears the pointer's emphasis only while it is still on that row.

`setEmphasis` takes the animatables to emphasize beyond the row's as an optional second argument. `TransitionSegment`'s `isRowHovered` prop is now `emphasized`.
