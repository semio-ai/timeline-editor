import { stampToVisualTime, type TimeDisplay } from "@semio/ui";
import {
  ViolationType,
  type DerivedSnapshot,
  type Namespace,
  type SelectionState,
  type Violation,
  type ViolationSet,
} from "../types";
import { computeWorldStamp } from "./compute-instance-time";
import { entityOfRow, entityRowId } from "./entity-row";

/** Each kind of violation's name, as the toolbar and the violation panel say it. */
export const VIOLATION_TYPE_LABELS: Record<ViolationType, string> = {
  [ViolationType.Upper]: "Upper Limit",
  [ViolationType.Lower]: "Lower Limit",
  [ViolationType.Velocity]: "Velocity Limit",
  [ViolationType.Acceleration]: "Acceleration Limit",
  [ViolationType.Jerk]: "Jerk Limit",
  [ViolationType.Torque]: "Torque Limit",
  [ViolationType.Rate]: "Rate Limit",
  [ViolationType.Reach]: "Target Not Reached",
};

/**
 * Each kind's short name, for where the context already says it is a limit
 * and the room is shared: the popover's rows beside a track's name.
 */
export const VIOLATION_TYPE_SHORT_LABELS: Record<ViolationType, string> = {
  [ViolationType.Upper]: "Upper",
  [ViolationType.Lower]: "Lower",
  [ViolationType.Velocity]: "Velocity",
  [ViolationType.Acceleration]: "Acceleration",
  [ViolationType.Jerk]: "Jerk",
  [ViolationType.Torque]: "Torque",
  [ViolationType.Rate]: "Rate",
  [ViolationType.Reach]: "Reach",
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
 * Every kind of violation, in the order the toolbar's Types menu and the
 * inspector list them: a track's kinds ({@link TRACK_VIOLATION_TYPES}), then
 * a rig target's.
 */
export const VIOLATION_TYPES: readonly ViolationType[] = [
  ...TRACK_VIOLATION_TYPES,
  ViolationType.Reach,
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
 * What a selection shows violations of: each selected track's, and an
 * entity's own (`Violation.subject`) when its row is the selection's anchor,
 * as selecting the entity's row makes it. A track selected on its own leaves
 * its entity's own violations out.
 */
export interface ViolationSelection {
  trackIds: ReadonlySet<string>;
  /** The namespaces whose entity row is selected. */
  entities: ReadonlySet<string>;
}

/**
 * The violations `selection` covers. Tracks are selected by id across
 * instances, and an animation's tracks keep their ids on every entity it
 * plays on, so the entity's row is told by the anchor rather than by its
 * tracks.
 */
export function violationSelection(selection: SelectionState): ViolationSelection {
  const anchor = selection.reference?.rowId;
  const entity = anchor === undefined ? undefined : entityOfRow(anchor);
  return {
    trackIds: new Set(selection.keypoints.keys()),
    entities: new Set(entity === undefined ? [] : [entity]),
  };
}

/** Whether a selection covers anything at all. */
export function selectsAny(selection: ViolationSelection): boolean {
  return selection.trackIds.size > 0 || selection.entities.size > 0;
}

/** Whether `selection` covers `violation`: its track, or its entity's row for an entity's own. */
export function inViolationSelection(violation: Violation, selection: ViolationSelection): boolean {
  return violation.trackId === undefined
    ? selection.entities.has(violation.namespace)
    : selection.trackIds.has(violation.trackId);
}

/**
 * What a violation is about, as one key: its track's id, or for an entity's
 * own violation, the entity's row and its subject. Two violations with the
 * same key and kind on the same instance are the same limit broken again.
 */
export function violationSubjectKey(violation: Violation): string {
  return violation.trackId ?? entitySubjectKey(violation.namespace, violation.subject ?? "");
}

/** The key of an entity's own subject: its entity's row, then the subject (`entity:ns#joint`). */
export function entitySubjectKey(namespaceId: string, subject: string): string {
  return `${entityRowId(namespaceId)}#${subject}`;
}

/**
 * The violations the timeline shows, once each: every row's, of no hidden
 * kind, and, with a `selection`, only those it covers. A violation a row holds
 * for several of its instances is one violation per instance, as each is its
 * own id.
 */
export function shownViolations(
  rows: DerivedSnapshot["rows"] | undefined,
  hiddenTypes: ReadonlySet<ViolationType>,
  selection?: ViolationSelection,
): Violation[] {
  const byId = new Map<string, Violation>();
  for (const row of Object.values(rows ?? {})) {
    for (const violation of Object.values(row.computed.violationSet.violations)) {
      if (hiddenTypes.has(violation.type)) continue;
      if (selection && !inViolationSelection(violation, selection)) continue;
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
 * a `selection`, only segments with a violation it covers stay.
 */
export function shownViolationSegments(
  violationSet: ViolationSet,
  hiddenTypes: ReadonlySet<ViolationType>,
  selection?: ViolationSelection,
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
  if (!selection) return shown;
  return shown.filter((segment) =>
    segment.violations.some((vid) => {
      const violation = violationSet.violations[vid];
      return violation !== undefined && inViolationSelection(violation, selection);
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
 * playhead read. A track's violation's stamps are its animation's, so its
 * instance's offset and timescale place it (`computeWorldStamp`); an instance
 * no namespace holds leaves the stamps as they are, and an entity's own
 * violation is on the timeline's clock already.
 */
export function violationWorldRange(
  violation: Violation,
  namespaces: Record<string, Namespace>,
): { start: number; end: number } {
  const settings =
    violation.instanceId === undefined
      ? undefined
      : namespaces[violation.namespace]?.animationInstances[violation.instanceId]?.settings;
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
  [ViolationType.Reach]: "The rig's pose falls short of its target, or cannot place the target.",
};
