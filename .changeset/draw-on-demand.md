---
"@semio/timeline-editor": patch
---

The timeline's canvases draw a frame only when something they show changes, so an idle sheet draws nothing and requests no animation frames. Playback, scrubbing, the host's writes to the store, pan and zoom, springs, morphs and a restored WebGL context each ask for their own frames. The setting is the timeline's own, apart from `@semio/utils`' shared one: `setTimelineFrameloop(CanvasFrameloop.Always)` draws every frame again, and `setTimelineFrameloop(undefined)` follows the shared setting. `requestTimelineRedraw()` asks the timeline's canvases for a frame when a host changes what they draw by a path the timeline cannot observe.
