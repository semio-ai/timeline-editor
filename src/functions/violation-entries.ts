import type { AnimatableValue, RawValue } from "@semio/data";
import { DEFAULT_COLOR } from "../constants";
import type { AnimationData } from "../store-types";
import { ViolationType, type DerivedTrackSnapshot, type TrackKey, type Violation } from "../types";
import { controlColor, overriddenName } from "./control-appearance";
import { entityRowId } from "./entity-row";
import { violationSubjectKey, violationWorldRange } from "./violation-types";

/** One level of the track list's hierarchy, as an entry's path names it. */
export interface ViolationPathStep {
  /**
   * The track list's row id; `track:<key>` for a track the list has no row
   * for; or for an entity's own subject, its key (`entitySubjectKey`).
   */
  id: string;
  name: string;
  /** Its place in the track list, for ordering groups as the list orders its rows. */
  order: number;
}

/**
 * A violation as a host's inspector lists it, with what it needs to show and
 * reach it. An entity's own violation (`Violation.subject`) is listed under
 * its entity's row, under its subject's name.
 */
export interface ViolationEntry {
  violation: Violation;
  /** Its track's key; none for an entity's own violation. */
  trackKey?: TrackKey;
  /**
   * What it is about, as one key: its track's key, or for an entity's own
   * violation its subject's (`entitySubjectKey`).
   */
  key: string;
  /**
   * The track's own row in the track list — the smallest row holding the
   * track — or the entity's row for an entity's own violation, which Go To
   * and Filter by Track select; `null` when no row holds it.
   */
  rowId: string | null;
  /**
   * The track list's hierarchy from its top down to what broke, whose last
   * step is the track, or an entity's subject, under its own name: the groups
   * a By Track tree nests it in.
   */
  path: ViolationPathStep[];
  /** The track's name, or an entity's subject. */
  name: string;
  /** The namespace's name, when the editor holds several namespaces. */
  context?: string;
  /** The track's type glyph (`DataIcon`); none for an entity's subject. */
  iconCode: string;
  /** The track's colour, or the default for an entity's subject. */
  color: string;
  /** The interval on the timeline's clock (`violationWorldRange`). */
  range: { start: number; end: number };
}

/** The editor state {@link violationEntries} reads. */
export type ViolationEntryState = Pick<
  AnimationData,
  | "derivedSnapshot"
  | "tracks"
  | "animatables"
  | "controlOverrides"
  | "namespaces"
  | "instancedTrackSources"
  | "sourceRowIds"
  | "hostEntityViolations"
>;

/**
 * Every violation the editor holds on its stored tracks, and every entity's
 * own (`hostEntityViolations`), for a host's inspector: the canonical
 * violations of each track, leaving out the kinds in `hiddenTypes`, in
 * timeline order — by start, then by name.
 *
 * On a track the editor checks, a drag's preview is not listed. On a track the
 * host checks, the canonical violations are the host's latest
 * (`hostViolations`), which during a drag are the preview's.
 */
export function violationEntries(
  state: ViolationEntryState,
  hiddenTypes: ReadonlySet<ViolationType> = new Set(),
): ViolationEntry[] {
  const snapshot = state.derivedSnapshot;
  if (!snapshot) return [];
  const sources = state.instancedTrackSources;

  // Each track's own row: the smallest source row whose keys include it.
  const rowOf = new Map<TrackKey, { rowId: string; size: number }>();
  for (const [rowId, row] of Object.entries(snapshot.rows ?? {})) {
    if (!sources[rowId]) continue;
    for (const key of row.trackKeys) {
      const held = rowOf.get(key);
      if (!held || row.trackKeys.length < held.size) {
        rowOf.set(key, { rowId, size: row.trackKeys.length });
      }
    }
  }
  const order = new Map(state.sourceRowIds.flat.map((rowId, index) => [rowId, index]));
  const pathOf = (rowId: string, name: string): ViolationPathStep[] => {
    const path: ViolationPathStep[] = [];
    for (let id: string | undefined = rowId; id && sources[id]; id = sources[id].parentId) {
      path.unshift({
        id,
        name: sources[id].name ?? id,
        order: order.get(id) ?? Number.MAX_SAFE_INTEGER,
      });
    }
    path[path.length - 1] = { ...path[path.length - 1], name };
    return path;
  };
  const severalNamespaces = Object.keys(state.namespaces).length > 1;

  const entries: ViolationEntry[] = [];
  for (const [key, derived] of Object.entries(snapshot.tracks) as [
    TrackKey,
    DerivedTrackSnapshot,
  ][]) {
    for (const violation of derived.canonical.violations) {
      if (hiddenTypes.has(violation.type)) continue;
      const track = violation.trackId === undefined ? undefined : state.tracks[violation.trackId];
      const animatableId = derived.metadata?.animatableId ?? track?.animatableId;
      const animatable = animatableId ? state.animatables[animatableId] : undefined;
      // The track list's own fallbacks, so a track reads the same in both.
      const name =
        overriddenName(state.controlOverrides, animatableId) ||
        track?.name ||
        animatable?.name ||
        track?.animatableId ||
        violation.trackId ||
        key;
      const rowId = rowOf.get(key)?.rowId ?? null;
      entries.push({
        violation,
        trackKey: key,
        key,
        rowId,
        path:
          rowId === null
            ? [{ id: `track:${key}`, name, order: Number.MAX_SAFE_INTEGER }]
            : pathOf(rowId, name),
        name,
        context: severalNamespaces ? state.namespaces[violation.namespace]?.name : undefined,
        iconCode: (rowId && sources[rowId]?.data[0]?.iconCode) || "none",
        color: controlColor(state, animatableId, track) || DEFAULT_COLOR,
        range: violationWorldRange(violation, state.namespaces),
      });
    }
  }
  for (const [namespaceId, own] of Object.entries(state.hostEntityViolations ?? {})) {
    const namespace = state.namespaces[namespaceId];
    if (!namespace || !own) continue;
    const entityRow = entityRowId(namespaceId);
    const rowId = sources[entityRow] ? entityRow : null;
    const entityName = namespace.name || namespaceId;
    const entityPath = rowId === null ? [] : pathOf(rowId, entityName);
    // A subject sorts right after its entity's row, ahead of its tracks.
    const subjectOrder = (order.get(entityRow) ?? Number.MAX_SAFE_INTEGER - 1) + 0.5;
    for (const violation of own) {
      if (hiddenTypes.has(violation.type)) continue;
      const key = violationSubjectKey(violation);
      const name = violation.subject || entityName;
      entries.push({
        violation,
        key,
        rowId,
        path: [...entityPath, { id: key, name, order: subjectOrder }],
        name,
        context: severalNamespaces ? entityName : undefined,
        iconCode: "none",
        color: DEFAULT_COLOR,
        range: violationWorldRange(violation, state.namespaces),
      });
    }
  }
  return entries.sort((a, b) => a.range.start - b.range.start || a.name.localeCompare(b.name));
}

/** How far a violation went: its worst value, when, and the limit it broke. */
export interface ViolationMeasure {
  peak?: number;
  /** When the peak occurs, in the violation's own stamps. */
  peakStamp?: number;
  limit?: number;
}

/** How many points of a curve {@link measureViolation} reads across a violation's interval. */
const MEASURE_SAMPLES = 48;

/**
 * The value a violation's kind measures over time, in the violation's own
 * stamps, for a kind the editor checks from its curve: the value for a bound,
 * the rate of change for a velocity. `undefined` for a kind the curve cannot
 * give — a host's acceleration, jerk or torque, and an enumerated track's rate.
 *
 * A velocity is the rate on the timeline's clock, as the editor checks it: the
 * curve's rate in its own time, times the instance's timescale. Read in the
 * curve's own time alone, an instance played at twice the speed would chart
 * under a limit it breaks.
 */
export function violationSeries(
  violation: Violation,
  derived: DerivedTrackSnapshot | undefined,
): ((stamp: number) => number | undefined) | undefined {
  if (!derived) return undefined;
  const numeric = (value: RawValue | undefined) =>
    typeof value === "number" && Number.isFinite(value) ? value : undefined;
  switch (violation.type) {
    case ViolationType.Upper:
    case ViolationType.Lower:
      return (stamp) => numeric(derived.canonical.curve(stamp));
    case ViolationType.Velocity: {
      const timescale = Math.abs(derived.metadata?.timescale ?? 1);
      return (stamp) => {
        const rate = numeric(derived.canonical.derivative(stamp));
        return rate === undefined ? undefined : rate * timescale;
      };
    }
    default:
      return undefined;
  }
}

/**
 * A violation's peak and limit: the host's, when it measured them
 * (`Violation.detail`), or else read from the curve across the interval
 * against the animatable's constraints — the highest value over an upper
 * bound, the lowest under a lower one, the fastest change over a velocity.
 */
export function measureViolation(
  violation: Violation,
  derived: DerivedTrackSnapshot | undefined,
  animatable: AnimatableValue | undefined,
): ViolationMeasure {
  if (violation.detail) return { ...violation.detail };
  const constraints = (animatable?.constraints ?? {}) as Record<string, unknown>;
  const number = (value: unknown) => (typeof value === "number" ? value : undefined);
  const limit =
    violation.type === ViolationType.Upper
      ? number(constraints.max)
      : violation.type === ViolationType.Lower
        ? number(constraints.min)
        : violation.type === ViolationType.Velocity
          ? number(constraints.velocity)
          : undefined;
  const series = violationSeries(violation, derived);
  if (!series) return { limit };
  // A bound's peak is its furthest value past it, whatever the bound's sign;
  // a rate's limit is a magnitude, so its peak is its largest size.
  const worse = (a: number, b: number) =>
    violation.type === ViolationType.Upper
      ? b > a
      : violation.type === ViolationType.Lower
        ? b < a
        : Math.abs(b) > Math.abs(a);
  const { start, end } = violation.stampRange;
  let peak: number | undefined;
  let peakStamp: number | undefined;
  for (let index = 0; index <= MEASURE_SAMPLES; index += 1) {
    const stamp = start + ((end - start) * index) / MEASURE_SAMPLES;
    const value = series(stamp);
    if (value === undefined) continue;
    if (peak === undefined || worse(peak, value)) {
      peak = value;
      peakStamp = stamp;
    }
  }
  return { peak, peakStamp, limit };
}

/**
 * How far past its limit a violation's peak went, and that as a share of the
 * limit; `undefined` without both. A rate's limit is a magnitude, so its peak
 * counts by its size.
 */
export function violationOvershoot(
  type: ViolationType,
  measure: ViolationMeasure,
): { amount: number; percent?: number } | undefined {
  const { peak, limit } = measure;
  if (peak === undefined || limit === undefined) return undefined;
  const amount =
    type === ViolationType.Upper
      ? peak - limit
      : type === ViolationType.Lower
        ? limit - peak
        : Math.abs(peak) - Math.abs(limit);
  return { amount, percent: limit === 0 ? undefined : (amount / Math.abs(limit)) * 100 };
}
