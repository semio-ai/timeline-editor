---
"@semio/timeline-editor": minor
---

The top ruler draws how far a host's simulation follows the timeline's motion. A host writes `simulationSpans`, each a `SimulationSpan` with `start` and `end` on the timeline's clock and a `state` of `simulated` or `invalidated`; the ruler draws them as a 2 px line along its foot, under its ticks, in Semio's info teal for a simulated stretch and its warning yellow for an invalidated one, both softened, with an invalidated stretch shown over a simulated one where they overlap. The line takes no pointer events, and with no spans the ruler draws none. `SimulationSpan` is exported with the editor's other types.
