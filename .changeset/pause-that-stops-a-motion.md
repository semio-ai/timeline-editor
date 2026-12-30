---
"@semio/timeline-editor": minor
---

A host that moves a device to the playhead of the paused player offers a pause while it moves: `updateStopMotion(stop)` has the time controls show a pause, which calls `stop`, and `updateStopMotion(undefined)` a play again. `isPausable` tells which of the two they show.
