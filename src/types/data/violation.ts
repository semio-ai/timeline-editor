/**
 * One continuous interval in which one limit is broken.
 *
 * Most violations are a track's: they name its track and instance, and their
 * stamps are the instance's own. A host can also report a violation of an
 * entity as a whole (`AnimationData.hostEntityViolations`) where no track
 * applies — a robot's joint that no track moves, held beyond its torque limit
 * while the robot's other joints move. Such a violation names no track or
 * instance, names what broke in `subject`, and its stamps are the timeline's
 * own.
 */
export interface Violation {
  /** Derived from the violation's track instance, type and start, so it is stable across rebuilds. */
  id: string;
  /**
   * Where the violation applies, in milliseconds: of its instance's time for a
   * track's, of the timeline's for an entity's.
   */
  stampRange: { start: number; end: number };
  /** Violation category. */
  type: ViolationType;
  /** The track it was detected on; none for an entity's violation. */
  trackId?: string;
  /** The namespace (entity) it belongs to. */
  namespace: string;
  /** The instance of its track; none for an entity's violation. */
  instanceId?: string;
  /**
   * What broke, for an entity's violation, as the host names it: a robot's
   * joint, say. A track's violation is named by its track.
   */
  subject?: string;
  /**
   * For an entity's violation about some of its controls, the host control
   * group that holds them (`ControlListGroup.id`), in the rows of instance
   * `instanceId`: the violation sits on that group's row and every row
   * holding it, as a track's sits on the rows holding its track. Where the
   * group draws no row, the closest group enclosing it in `controlGroups`
   * that draws one stands in; where none does, the entity's row and the
   * timeline's still show it.
   */
  group?: { id: string; instanceId: string };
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
 * - Reach: a rig's solved pose falls short of what its target asks for, or
 *   the target cannot be placed at all.
 *
 * The editor checks Upper, Lower, Velocity and Rate itself on every track
 * the host does not check (`AnimationData.hostViolations`); on a track the host
 * checks, every violation is the host's, and Acceleration, Jerk and Torque come
 * from the host only. Reach is the host's, about a rig target rather than a
 * track's values.
 */
export enum ViolationType {
  Upper = "upper",
  Lower = "lower",
  Velocity = "velocity",
  Acceleration = "acceleration",
  Jerk = "jerk",
  Torque = "torque",
  Rate = "rate",
  Reach = "reach",
}
