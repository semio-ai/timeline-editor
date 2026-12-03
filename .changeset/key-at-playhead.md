---
"@semio/timeline-editor": patch
---

Every path that asks whether a key is at the playhead now answers the same way: the key buttons, adding and removing keys, the value slider, pasting, and a host's `updateKeypoint` call naming a time but no key (how a scene edit keys a value). A key counts as at a time when it is within `KEY_STAMP_TOLERANCE_MS` (0.1 ms) of it, measured in world time. Before, the slider matched only within 1e-6 ms, the buttons and `updateKeypoint` only exactly, and paste within 1 ms. A key placed between frames on purpose stays its own key.

Double-clicking to seek, its hover preview and dragging the playhead now snap to a key within 6 px of the pointer before snapping to the nearest frame, and Alt still places the playhead exactly. Double-clicking a key that sits between frames used to put the playhead on the frame beside it, so the slider keyed a second pose there instead of editing the key.

Keys added to a row beside its key at the playhead go at that key's time. A paste now replaces only a key within the tolerance of its time, not one up to 1 ms away. New exports: `KEY_STAMP_TOLERANCE_MS`, `isSameKeyStamp`, `findKeyAtStamp`, `keysNearStamp`, `localToWorld`, `KEY_SNAP_RADIUS_PX`, `keyWorldStamps`, `snapPlayheadStamp` and `usePlayheadSnap`, so a host can match and snap keys by the same rule.
