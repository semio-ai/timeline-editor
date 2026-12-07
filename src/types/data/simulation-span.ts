/**
 * A stretch of the timeline the host simulates, on the timeline's own clock
 * (where the ruler and the playhead read), from `start` to `end`
 * milliseconds. `simulated` is a stretch whose simulation follows the motion
 * as it stands; `invalidated` is one whose simulation an edit has made out of
 * date, or that has not been simulated yet.
 */
export interface SimulationSpan {
  readonly start: number;
  readonly end: number;
  readonly state: "simulated" | "invalidated";
}
