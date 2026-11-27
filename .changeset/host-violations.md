---
"@semio/timeline-editor": minor
---

A host can check tracks itself. `hostViolations`, keyed by track key, holds the violations a host computed; on a track whose key is there the editor runs none of its own checks and shows the host's, for the stored tracks and for a drag's preview alike. `ViolationType` gains `Torque`, and a `Violation` can carry its `detail`: the worst value in its range, when it occurs, and the limit it broke.
