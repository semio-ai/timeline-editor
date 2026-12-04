---
"@semio/timeline-editor": patch
---

The sheet's canvases now wait for their content (a text's font, for one) inside their own three.js tree. Before, a canvas whose content was still loading suspended into the host page, and a host with no Suspense boundary above the sheet committed nothing anywhere until it finished.
