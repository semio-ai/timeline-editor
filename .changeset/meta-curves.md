---
"@semio/timeline-editor": minor
---

The editor draws curves a host derives from its tracks. A host writes `metaCurves`, keyed by track id, with each `MetaCurve`'s `timesMs` and `values` in the track's clip-local time; a single-track row in spline mode draws its track's curve as a thin line on the row's value axis, through the row's instance transform. The editor only reads `metaCurves`, and draws nothing for a track without one. `MetaCurve` is exported with the editor's other types.
