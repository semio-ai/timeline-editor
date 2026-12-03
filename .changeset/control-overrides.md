---
"@semio/timeline-editor": minor
---

Add host-supplied control overrides (`controlOverrides`, `setControlOverride`) and resolve every control and track colour and name through `controlColor` and `controlName`. A recolour or rename of a control, its track row or its axis group now writes the control's override instead of the model's animatable, the track's colour or the group name an animation stores. `updateControlColor` is removed; `setControlOverride` replaces it.
