---
"@semio/timeline-editor": minor
---

An entity's own violation can name the host control group it is about, and a rig target that is not reached has a kind of its own.

- `Violation.group` (`{ id, instanceId }`) names a host control group (`ControlListGroup.id`) in one instance's rows. A violation in `hostEntityViolations` that names one also sits on that group's row and every row above it, so a parent row's status marker always leads to a child showing the same violation. A group that draws no row in that instance (the animation keys none of its controls) is stood in for by the closest group enclosing it in `controlGroups` that draws one; with none, the violation stays on the entity's row and the timeline's.
- `ViolationType.Reach` ("Target Not Reached") is a host's report that a rig's solved pose falls short of its target, or that the target cannot be placed.
- `VIOLATION_TYPES` lists every kind in the order the toolbar's Types menu shows them: `TRACK_VIOLATION_TYPES`, then `Reach`.
