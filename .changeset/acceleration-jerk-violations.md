---
"@semio/timeline-editor": minor
---

`ViolationType` gains `Acceleration` and `Jerk`, which the violation panel labels and describes. The editor does not check them itself: a host that computes them reports them. A composite value split into one animatable per axis now gives each axis its `acceleration` and `jerk` limits, as it gives `velocity`.
