---
"@semio/timeline-editor": patch
---

A track is flagged for its velocity only against a positive velocity limit. A limit of 0 counts as no limit, because a robot description that states none for a joint is stored as 0; so do `null` and `NaN`.
