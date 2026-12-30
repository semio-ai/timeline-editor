---
"@semio/timeline-editor": minor
---

The player store tells a playhead being dragged from one taken elsewhere at once: `resetPlayer(time, { scrubbing: true })` is one move of a drag, and `scrubbing` says whether the last one was. A host that moves a device with the playhead can follow a drag and make one move of a click. The playhead's cart says so of its drag.
