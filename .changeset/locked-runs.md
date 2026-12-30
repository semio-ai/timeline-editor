---
"@semio/timeline-editor": minor
---

A host whose devices follow the player can lock its runs: while `updateRunLock` on the player store states a reason and the player runs, edits, speed, direction, bounds and playhead stay as they are, and their controls are disabled with that reason as their tooltip. Looping, bounce and Pause still work. `runLockOf` gives the reason while a run is locked.
