import { stampToVisualTime, type TimeDisplay } from "@semio/ui";
import {
  ViolationType,
  type DerivedSnapshot,
  type Namespace,
  type Violation,
  type ViolationSet,
} from "../types";
import { computeWorldStamp } from "./compute-instance-time";

/** Each kind of violation's name, as the toolbar and the violation panel say it. */
export const VIOLATION_TYPE_LABELS: Record<ViolationType, string> = {
  [ViolationType.Upper]: "Upper Limit",
  [ViolationType.Lower]: "Lower Limit",
  [ViolationType.Velocity]: "Velocity Limit",
  [ViolationType.Acceleration]: "Acceleration Limit",
  [ViolationType.Jerk]: "Jerk Limit",
  [ViolationType.Torque]: "Torque Limit",
  [ViolationType.Rate]: "Rate Limit",
};

/**
 * The kinds a track's values can break, in the order the toolbar's Types menu
 * lists them: the bounds, then the rates of change in rising order, then the
 * force, then the enumerated values' rate.
 */
export const TRACK_VIOLATION_TYPES: readonly ViolationType[] = [
  ViolationType.Upper,
  ViolationType.Lower,
  ViolationType.Velocity,
  ViolationType.Acceleration,
  ViolationType.Jerk,
  ViolationType.Torque,
  ViolationType.Rate,
];

/**
 * The name of every violation band's mesh in the timeline's scene, with the
 * kinds of violation it draws as its `userData.violationTypes`: how a test of
 * the rendered timeline finds the bands it draws.
 */
export const VIOLATION_BAND_NAME = "violation-band";

/** The most the toolbar's count shows; anything above reads as `99+`. */
export const MAX_SHOWN_VIOLATION_COUNT = 99;

/**
 * The violations the timeline shows, once each: every row's, of no hidden
 * kind, and, when tracks are selected, only theirs. A violation a row holds
 * for several of its instances is one violation per instance, as each is its
 * own id.
 */
export function shownViolations(
  rows: DerivedSnapshot["rows"] | undefined,
  hiddenTypes: ReadonlySet<ViolationType>,
  selectedTrackIds?: ReadonlySet<string>,
): Violation[] {
  const byId = new Map<string, Violation>();
  for (const row of Object.values(rows ?? {})) {
    for (const violation of Object.values(row.computed.violationSet.violations)) {
      if (hiddenTypes.has(violation.type)) continue;
      if (selectedTrackIds && !selectedTrackIds.has(violation.trackId)) continue;
      byId.set(violation.id, violation);
    }
  }
  return [...byId.values()];
}

/** A count as the toolbar shows it in its three characters: `99+` past 99. */
export function violationCountLabel(count: number): string {
  return count > MAX_SHOWN_VIOLATION_COUNT
    ? `${MAX_SHOWN_VIOLATION_COUNT.toString()}+`
    : count.toString();
}

/**
 * The segments of a row's violation set the timeline draws: each keeps only
 * the violations of kinds the timeline shows, one left with none is dropped —
 * so its band, its colour and its popover leave hidden kinds out — and, with
 * `selectedTrackIds`, only segments with a violation of a selected track stay.
 */
export function shownViolationSegments(
  violationSet: ViolationSet,
  hiddenTypes: ReadonlySet<ViolationType>,
  selectedTrackIds?: ReadonlySet<string>,
): ViolationSet["segments"] {
  const shown =
    hiddenTypes.size === 0
      ? violationSet.segments
      : violationSet.segments
          .map((segment) => {
            const kept = segment.violations.filter((vid) => {
              const type = violationSet.violations[vid]?.type;
              return type === undefined || !hiddenTypes.has(type);
            });
            return kept.length === segment.violations.length
              ? segment
              : { ...segment, violations: kept };
          })
          .filter((segment) => segment.violations.length > 0);
  if (!selectedTrackIds) return shown;
  return shown.filter((segment) =>
    segment.violations.some((vid) => {
      const trackId = violationSet.violations[vid]?.trackId;
      return trackId !== undefined && selectedTrackIds.has(trackId);
    }),
  );
}

/**
 * A violation's interval as the timeline labels time (`timeDisplay`), the
 * start and end joined by an en dash: `12f–30f` in frames. Stamps are
 * milliseconds.
 */
export function violationTimeRange(
  stampRange: { start: number; end: number },
  framerate: number,
  timeDisplay: TimeDisplay,
): string {
  const at = (stamp: number) => stampToVisualTime(stamp, 0, framerate, timeDisplay);
  return `${at(stampRange.start)}–${at(stampRange.end)}`;
}

/**
 * A violation's interval on the timeline's own clock, where the ruler and the
 * playhead read. A violation's stamps are its animation's, so its instance's
 * offset and timescale place it (`computeWorldStamp`); an instance no
 * namespace holds leaves the stamps as they are.
 */
export function violationWorldRange(
  violation: Violation,
  namespaces: Record<string, Namespace>,
): { start: number; end: number } {
  const settings =
    namespaces[violation.namespace]?.animationInstances[violation.instanceId]?.settings;
  if (!settings) return violation.stampRange;
  const { timescale, offset } = settings;
  return {
    start: computeWorldStamp(violation.stampRange.start, timescale, offset),
    end: computeWorldStamp(violation.stampRange.end, timescale, offset),
  };
}

/** What each kind of violation means, in a sentence, for a host's detail of one. */
export const VIOLATION_TYPE_SUMMARIES: Record<ViolationType, string> = {
  [ViolationType.Upper]: "The value goes above its upper bound.",
  [ViolationType.Lower]: "The value goes below its lower bound.",
  [ViolationType.Velocity]: "The value changes faster than its velocity limit allows.",
  [ViolationType.Acceleration]:
    "The value speeds up or slows down faster than its acceleration limit allows.",
  [ViolationType.Jerk]: "The acceleration changes faster than its jerk limit allows.",
  [ViolationType.Torque]: "The joint needs more torque or force than its actuator delivers.",
  [ViolationType.Rate]: "The value updates more often than its rate limit allows.",
};
