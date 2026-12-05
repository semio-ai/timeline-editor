---
"@semio/timeline-editor": patch
---

Depends on `@semio/utils` 0.7, whose `closestFrame` returns a frame's exact time. A key dragged or placed onto a frame now holds exactly that frame's time, so it shares a group or global row key with other tracks' keys at that frame instead of showing as a separate key in its own track's colour. Keys saved slightly off a frame by earlier versions keep their stamps until they are moved.
