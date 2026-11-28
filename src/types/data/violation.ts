/**
 * Single violation instance detected during playback or editing.
 */
export interface Violation {
  /** Unique violation id. */
  id: string;
  /** Stamp range (normalized timeline units) where the violation applies. */
  stampRange: { start: number; end: number };
  /** Violation category. */
  type: ViolationType;
  /** Track id where the violation was detected. */
  trackId: string;
  /** Namespace id for the violating instance. */
  namespace: string;
  /** Instance id for the violating track. */
  instanceId: string;
  /**
   * The worst value in the range, when it occurs and the limit it broke, for a
   * violation whose host measured them; in the track's value units per
   * second to the kind's power (rad/s² for an angular acceleration), N·m or N
   * for a torque.
   */
  detail?: ViolationDetail;
}

/** How far a violation went: its worst value, when, and the limit. */
export interface ViolationDetail {
  peak: number;
  /** When the peak occurs, in the range's stamp units. */
  peakStamp: number;
  limit: number;
}

/**
 * Violation categories:
 * - Upper/Lower: value exceeds configured bounds.
 * - Velocity: derivative exceeds allowed range.
 * - Acceleration: second derivative exceeds allowed range.
 * - Jerk: third derivative exceeds allowed range.
 * - Torque: the force a joint needs exceeds what its actuator delivers.
 * - Rate: enumerated value changes too frequently.
 *
 * The editor checks Upper, Lower, Velocity and Rate itself on every track
 * the host does not check (`AnimationData.hostViolations`); on a track the host
 * checks, every violation is the host's, and Acceleration, Jerk and Torque come
 * from the host only.
 */
export enum ViolationType {
  Upper = "upper",
  Lower = "lower",
  Velocity = "velocity",
  Acceleration = "acceleration",
  Jerk = "jerk",
  Torque = "torque",
  Rate = "rate",
}
