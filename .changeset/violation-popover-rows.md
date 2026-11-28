---
"@semio/timeline-editor": minor
---

A violation band's popover lists each violation as a row: the track's type glyph in the track's colour, its name and kind, its frames as the timeline labels time, and Show Details. Five rows show before the list scrolls. Show Details, or selecting a row, opens that violation in the host's inspector: the store's new `inspectedViolationId` names it, `inspectViolation(id)` sets it and opens the inspector, and `inspectViolation(undefined)` goes back to the list. The violation the inspector shows is the selected row. Closing the inspector (`setViolationListOpen(false)`) lets go of it. `violationTimeRange` formats an interval the way the rows do, for a host's own list.
