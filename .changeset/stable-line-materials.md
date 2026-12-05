---
"@semio/timeline-editor": patch
---

Keep timeline line materials alive across geometry edits so edits no longer dispose the shared shader programs, while releasing replaced geometry and unmounted materials.
