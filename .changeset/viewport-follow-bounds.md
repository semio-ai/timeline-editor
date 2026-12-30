---
"@semio/timeline-editor": patch
---

During playback the timeline scrolls only as far as it needs to. It holds still while both playback bounds are in view, stops scrolling once the bound ahead is in view, and centers the playhead only between them. Previously it always centered the playhead, even when the whole animation fit in the view.
