---
"@semio/timeline-editor": minor
---

A violation keeps its id while it moves. When a track is checked again, each violation takes the id of the previous one of the same instance, track and kind that it overlaps (`withStableIds`), and is the same object when nothing about it changed; a drag's preview keeps the ids of the stored track's violations it continues. A rebuild that changes no track's curve, duration, timescale or animatable — a selection, a view — checks no track again and keeps every violation list as it was. Hosts use `withStableIds` for their own violations too.
