---
"@semio/timeline-editor": minor
---

Violation bands draw at the user's salience (`preferences.violationSalience`): Medium is the plain band, Low halves its stripe and fill opacity, and High multiplies them by 1.6 up to 0.9, adds a 1 px solid edge along the band, and moves a track colour within 0.25 of the background in OKLab lightness away from it, lighter on the dark theme and darker on the light one, keeping its hue. The Storybook story `violations/Salience` shows twelve hues in all three saliences on both themes.
