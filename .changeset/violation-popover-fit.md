---
"@semio/timeline-editor": minor
---

The violation popover is 384 px wide, so a long joint name and its kind fit beside the frames and Show Details; anything longer truncates, whole on hover. Beside a track's name a row names the kind's short name (`VIOLATION_TYPE_SHORT_LABELS`: Torque, Velocity, Upper…), as every row is a limit's, and a row showing the kind alone keeps its full label. A header over several tracks counts them — "2 tracks", "1 track and UR3", or the entity's name for its own violations — in place of the fallback label it showed.
