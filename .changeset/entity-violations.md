---
"@semio/timeline-editor": minor
---

A host can report violations of an entity as a whole, where no track applies — a robot's joint no track moves breaking its torque limit — through `AnimationData.hostEntityViolations`, by namespace id. Such a violation names no track or instance (`Violation.trackId` and `instanceId` are now optional) and names what broke in `Violation.subject`, with its stamps in the timeline's time.

- An entity the host checks this way always has its entity row, where its own violations sit, and the timeline's row shows them with every other band.
- The popover names each by its subject, in the default colour; the inspector's entries (`violationEntries`) list them under the entity's row, each `ViolationEntry` keyed by `key` (its track's key, or its subject's `entitySubjectKey`), with `trackKey` set only for a track's.
- Selected Tracks shows an entity's own violations only while its row is the selection's anchor: `shownViolations` and `shownViolationSegments` take a `ViolationSelection` (`violationSelection(selectionState)`) in place of a set of track ids.
- A row draws each violation in the row's own time: a row over several instances, or an entity's row, places each band by its own instance's offset and timescale, where it drew a track's stamps unconverted. `computeViolationSet` takes how to place each violation in the row's time.
- `withStableIds` tells an entity's own violations apart by their subject.
