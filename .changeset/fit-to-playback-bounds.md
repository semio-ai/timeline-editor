---
"@semio/timeline-editor": patch
---

The minimap menu's "Fit to Viewport" now shows exactly the playback bounds, including a start before zero, an end past the last key, or a shorter loop window. The toolbar's "Fit to Content" still shows the whole animation, and now widens to include a playback bound outside it. Previously both showed only zero to the animation's duration.

The minimap strip also shows the playback bounds when they reach outside the animation. Previously it always covered zero to the animation's duration, so a bound before zero could not be seen there.
