---
"@semio/timeline-editor": patch
---

Control names and colours read consistently across the timeline and the Controls list:

- A Controls row shows a person's name for an axis ahead of the axis letter.
- A group of several controls keeps its own name when one of them is renamed.
- Renaming a group of a nested control's axes names that control (`arm.position`, not `arm`).
- A Controls group of one control's axes shows that control's name.
- Recolouring a track of no control colours that track alone.
- A box selection under a search keeps the keys of a track found by its control's given name.

The keys at the playhead count only keys within the tolerance of the playhead itself, measured in world time under a timescale, as every other key-at-playhead lookup does.
