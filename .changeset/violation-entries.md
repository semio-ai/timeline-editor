---
"@semio/timeline-editor": minor
---

`violationEntries` lists every violation on the stored tracks for a host's inspector, in timeline order, each with its track's own row in the track list, its path through the track list's hierarchy, its name, glyph and colour, and its interval on the timeline's clock. `measureViolation` gives a violation's peak and limit, the host's when it measured them and otherwise read from the curve against the animatable's constraints; `violationSeries` gives the value a bound or velocity violation measures over time; `violationOvershoot` gives how far past its limit the peak went. `DataIcon`, the track list's type glyph, is exported for a host listing tracks. `VIOLATION_TYPE_SUMMARIES` says what each kind of violation means, in a sentence. A velocity reads on the timeline's clock, by the instance's timescale, and a bound's peak is its furthest value past it whatever the bound's sign.
